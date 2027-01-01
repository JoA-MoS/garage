import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';

import { withoutNul } from '../app/storable';
import {
  isUuid,
  Question,
  Run,
  RunState,
  StepRun,
  StepState,
  Worker,
} from '../entities';
import type { Manifest, Resource } from '../entities';
import { lockVideo } from '../videos/lock-video';
import { assertValidSettings } from '../videos/settings-validation';
import { fixedSettings, SettingsService } from '../videos/settings.service';

import {
  assertDrawn,
  assertManifest,
  assertMeasurements,
  assertObject,
  assertOutputs,
  assertQuestion,
  assertTexts,
} from './input-validation';
import { QueueError } from './queue-error';
import { RunEvents } from './run-events';
import { nowReady, runState } from './run-state';

const MAX_TRIES = 3;
const STOPPED_RESPONDING =
  'The processing machine stopped responding three times';

/*
 * Locks are taken in this order, by everyone who changes runs or steps:
 * video, worker, run, then what belongs to the run (steps, questions).
 * Nothing changes a run's steps without holding the run. So two steps that end
 * together see each other, and a report and a cancel can't cross.
 *
 * A claim is the only one to hold several runs. It waits for at most one, and
 * for that before it holds any other; the rest it takes with SKIP LOCKED.
 *
 * Times are the database's: clock_timestamp(), because now() is when the
 * transaction began, which can be long before it got its locks.
 */
const NOW = () => 'clock_timestamp()';
const IN_A_LEASE = () => `clock_timestamp() + interval '60 seconds'`;

const UNFINISHED = `run.state IN ('QUEUED', 'RUNNING', 'NEEDS_INPUT')`;

const isSilent = `run."workerId" IS NOT NULL AND NOT EXISTS (
  SELECT FROM workers worker WHERE worker.id = run."workerId"
  AND worker."lastSeenAt" > clock_timestamp() - interval '60 seconds')`;

const hasStep = (...states: StepState[]) => `EXISTS (
  SELECT FROM step_runs step WHERE step."runId" = run.id
  AND step.state IN (${states.map((state) => `'${state}'`).join(', ')}))`;

export interface Claim {
  lease: string;
  runId: string;
  videoId: string;
  stepId: string;
  version: number;
  force: boolean;
  settings: Record<string, unknown>;
  /** What the coach answered, until it has been saved into the settings. */
  answer: Question | null;
}

export interface StepProgress {
  done: number;
  total?: number | null;
  note: string;
}

export type NewQuestion = Pick<
  Question,
  'kind' | 'message' | 'pictures' | 'details' | 'proposed' | 'settingsPath'
>;

export type StepResult = Pick<
  StepRun,
  'cacheKey' | 'outputs' | 'measurements' | 'warnings' | 'pictures'
> & { reused: boolean };

/** What a report is about. Its run is locked. */
interface Leased {
  manager: EntityManager;
  step: StepRun;
  videoId: string;
}

/**
 * Hands the steps of runs to workers, and takes in what they report. Announces
 * the runs that this changes, once it is committed.
 */
@Injectable()
export class QueueService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: SettingsService,
    private readonly events: RunEvents,
  ) {}

  /**
   * To be called each time a worker starts. Its name says which one it is.
   *
   * @throws InputError
   */
  async register(
    name: string,
    manifest: unknown,
    resources: Resource[],
  ): Promise<Worker> {
    assertTexts({ name });
    assertManifest(manifest);
    const { manager } = this.dataSource;
    await manager.query(
      `INSERT INTO workers (name, manifest, resources, "lastSeenAt")
       VALUES ($1, $2, $3, clock_timestamp())
       ON CONFLICT (name) DO UPDATE SET
         manifest = excluded.manifest,
         resources = excluded.resources,
         "lastSeenAt" = excluded."lastSeenAt",
         "updatedAt" = now()`,
      [name, JSON.stringify(manifest), JSON.stringify(resources)],
    );
    return manager.findOneByOrFail(Worker, { name });
  }

  /**
   * The next step for a worker with these resources free, if there is one.
   *
   * @throws QueueError UNKNOWN_WORKER
   */
  async claim(workerId: string, free: Resource[]): Promise<Claim | null> {
    if (!isUuid(workerId)) throw new QueueError('UNKNOWN_WORKER');
    const changed = new Set<string>();
    const claim = await this.dataSource.transaction(async (manager) => {
      // Also makes the claims of one worker take turns, or two at once could
      // give it two runs
      const worker = await markSeen(manager, workerId);
      if (!worker) throw new QueueError('UNKNOWN_WORKER');

      const current = await lockCurrentRun(manager, workerId);
      for (const id of await putBackExpired(manager)) changed.add(id);
      const runId =
        current && (await isBusy(manager, current))
          ? current
          : await lockNextRun(manager, workerId);
      const started = runId
        ? await startStep(manager, worker, runId, free)
        : null;
      if (started) changed.add(started.runId);
      return started;
    });
    for (const id of changed) this.events.changed(id);
    return claim;
  }

  /**
   * Also the heartbeat of a step that has no progress to report.
   *
   * @throws InputError
   */
  async progress(
    lease: string,
    progress: StepProgress | null,
  ): Promise<{ cancel: boolean }> {
    if (progress) assertTexts({ note: progress.note });
    return this.report(
      lease,
      async ({ manager, step }) => {
        await manager.update(StepRun, step.id, {
          leaseExpiresAt: IN_A_LEASE,
          ...(progress && {
            progressDone: progress.done,
            // Undefined would leave the total of an earlier report
            progressTotal: progress.total ?? null,
            progressNote: progress.note,
          }),
        });
        return { cancel: step.state === StepState.CANCELLED };
      },
      { evenIfCancelled: true },
    );
  }

  /** @throws InputError */
  async ask(lease: string, question: NewQuestion): Promise<void> {
    assertQuestion(question);
    return this.report(lease, async ({ manager, step }) => {
      await manager.save(Question, { ...question, stepRunId: step.id });
      await endLease(manager, step, {
        state: StepState.NEEDS_INPUT,
        // The tries before a question don't count against those after it
        tries: 0,
      });
      await settle(manager, step.runId);
    });
  }

  /** @throws InputError */
  async complete(
    lease: string,
    { reused, cacheKey, outputs, measurements, warnings, pictures }: StepResult,
  ): Promise<void> {
    assertTexts({ cacheKey: cacheKey ?? '', warnings });
    assertOutputs(outputs);
    assertMeasurements(measurements);
    assertDrawn(pictures);
    return this.report(lease, async ({ manager, step }) => {
      await endLease(manager, step, {
        state: reused ? StepState.REUSED : StepState.DONE,
        cacheKey,
        outputs: outputs as QueryDeepPartialEntity<StepRun>['outputs'],
        measurements,
        warnings,
        pictures,
        finishedAt: NOW,
      });
      await settle(manager, step.runId);
    });
  }

  /** Refuses no text, for a step must always be able to fail. */
  fail(lease: string, error: string): Promise<void> {
    return this.report(lease, async ({ manager, step }) => {
      await endLease(manager, step, {
        state: StepState.FAILED,
        error: withoutNul(error),
        finishedAt: NOW,
      });
      await settle(manager, step.runId);
    });
  }

  /** Gives a step back that the worker can't go on with, because it stops. */
  release(lease: string): Promise<void> {
    return this.report(
      lease,
      ({ manager, step }) =>
        endLease(
          manager,
          step,
          step.state === StepState.CANCELLED
            ? {}
            : { state: StepState.READY, tries: step.tries - 1 },
        ),
      { evenIfCancelled: true },
    );
  }

  /**
   * Replaces whole sections of the settings, in the run and for later runs.
   *
   * @throws InputError
   */
  async saveSettings(lease: string, changes: unknown): Promise<void> {
    assertObject('changes', changes);
    return this.report(
      lease,
      async ({ manager, step, videoId }) => {
        const video = await lockVideo(manager, videoId);
        if (!video) throw new QueueError('LEASE_LOST');
        await this.settings.change(videoId, changes, manager);

        const run = await manager.findOneByOrFail(Run, { id: step.runId });
        const settings = { ...run.settings, ...changes };
        assertValidSettings(settings, fixedSettings(video));
        await manager.update(Run, run.id, {
          settings: settings as QueryDeepPartialEntity<Run>['settings'],
        });

        const answer = await openAnswer(manager, step.id);
        // A step may save something else first. If it died then, and the answer
        // counted as saved, the answer would be lost.
        if (answer && answer.settingsPath in changes) {
          await manager.update(Question, answer.id, { appliedAt: NOW });
        }
        await manager.update(StepRun, step.id, { leaseExpiresAt: IN_A_LEASE });
      },
      { locksVideo: true },
    );
  }

  /**
   * Does `work` if the lease is still held, even if its time is over: only a
   * claim takes it away. Every report goes through here, so this is where
   * their transactions end; a claim's ends in `claim`.
   *
   * @throws QueueError LEASE_LOST
   */
  private async report<T>(
    lease: string,
    work: (leased: Leased) => Promise<T>,
    { evenIfCancelled = false, locksVideo = false } = {},
  ): Promise<T> {
    if (!isUuid(lease)) throw new QueueError('LEASE_LOST');
    const { runId, result } = await this.dataSource.transaction(
      async (manager) => {
        const [run] = await manager.query(
          `SELECT run.id, run."videoId", run."workerId" FROM runs run
         JOIN step_runs step ON step."runId" = run.id WHERE step.lease = $1`,
          [lease],
        );
        if (!run) throw new QueueError('LEASE_LOST');

        if (locksVideo) await lockVideo(manager, run.videoId);
        if (run.workerId) await markSeen(manager, run.workerId);
        await manager.query(`SELECT FROM runs WHERE id = $1 FOR UPDATE`, [
          run.id,
        ]);

        // Again, for it may have been lost while this waited
        const step = await manager.findOneBy(StepRun, { lease });
        if (!step || (step.state === StepState.CANCELLED && !evenIfCancelled)) {
          throw new QueueError('LEASE_LOST');
        }
        return {
          runId: step.runId,
          result: await work({ manager, step, videoId: run.videoId }),
        };
      },
    );
    // Also for a heartbeat: it ends `waitingForWorker`
    this.events.changed(runId);
    return result;
  }
}

/** Locks the worker's row. */
async function markSeen(
  manager: EntityManager,
  id: string,
): Promise<Worker | null> {
  await manager.update(Worker, { id }, { lastSeenAt: NOW });
  return manager.findOneBy(Worker, { id });
}

/**
 * The run that the worker last took a step from, if anything in it is ready or
 * running. The worker keeps to it, so this waits rather than skip it.
 */
async function lockCurrentRun(
  manager: EntityManager,
  workerId: string,
): Promise<string | undefined> {
  const [run] = await manager.query(
    `SELECT run.id FROM runs run
     WHERE run.id = (
       SELECT mine.id FROM runs mine
       JOIN step_runs step ON step."runId" = mine.id
       WHERE mine."workerId" = $1 AND step."startedAt" IS NOT NULL
       ORDER BY step."startedAt" DESC LIMIT 1
     )
     AND run."workerId" = $1
     AND ${UNFINISHED} AND ${hasStep(StepState.READY, StepState.RUNNING)}
     FOR UPDATE OF run`,
    [workerId],
  );
  return run?.id;
}

async function isBusy(manager: EntityManager, runId: string): Promise<boolean> {
  const [run] = await manager.query(
    `SELECT run.id FROM runs run WHERE run.id = $1
     AND ${UNFINISHED} AND ${hasStep(StepState.READY, StepState.RUNNING)}`,
    [runId],
  );
  return Boolean(run);
}

/** The oldest run that has something to do and no other worker. */
async function lockNextRun(
  manager: EntityManager,
  workerId: string,
): Promise<string | undefined> {
  const [run] = await manager.query(
    `SELECT run.id FROM runs run
     WHERE ${UNFINISHED}
     AND (run."workerId" IS NULL OR run."workerId" = $1)
     AND (run.manifest IS NULL OR ${hasStep(StepState.READY)})
     ORDER BY run."createdAt", run.id LIMIT 1
     FOR UPDATE OF run SKIP LOCKED`,
    [workerId],
  );
  return run?.id;
}

/**
 * Takes back steps whose worker has not been heard from, and frees the runs of
 * workers that are gone. Skips a run that is locked: its worker may be
 * reporting just now, which renews the lease.
 *
 * @returns the runs whose steps it changed
 */
async function putBackExpired(manager: EntityManager): Promise<Set<string>> {
  const locked: { id: string }[] = await manager.query(
    `SELECT run.id FROM runs run
     WHERE EXISTS (SELECT FROM step_runs step WHERE step."runId" = run.id
                   AND step."leaseExpiresAt" < clock_timestamp())
     OR (${UNFINISHED} AND ${isSilent})
     FOR UPDATE OF run SKIP LOCKED`,
  );
  if (!locked.length) return new Set();
  const runIds = locked.map(({ id }) => id);

  // Read only now: a report may have come just before the lock
  const expired = await manager
    .createQueryBuilder(StepRun, 'step')
    .where('step.runId IN (:...runIds)', { runIds })
    .andWhere('step.leaseExpiresAt < clock_timestamp()')
    .getMany();
  for (const step of expired) {
    if (step.state === StepState.CANCELLED) {
      await endLease(manager, step, {});
    } else if (step.tries < MAX_TRIES) {
      await endLease(manager, step, { state: StepState.READY });
    } else {
      await endLease(manager, step, {
        state: StepState.FAILED,
        error: STOPPED_RESPONDING,
        finishedAt: NOW,
      });
    }
  }
  const changed = new Set(expired.map((step) => step.runId));
  for (const runId of changed) await settle(manager, runId);

  await manager.query(
    `UPDATE runs run SET "workerId" = NULL, "updatedAt" = now()
     WHERE run.id = ANY($1) AND ${UNFINISHED} AND ${isSilent}
     AND NOT EXISTS (
       SELECT FROM step_runs step JOIN runs held ON held.id = step."runId"
       WHERE held."workerId" = run."workerId" AND step.lease IS NOT NULL)`,
    [runIds],
  );
  return changed;
}

/** Leases the run's first ready step that a free resource can run. */
async function startStep(
  manager: EntityManager,
  worker: Worker,
  runId: string,
  free: Resource[],
): Promise<Claim | null> {
  const run = await manager.findOneByOrFail(Run, { id: runId });
  // A run keeps the steps it began with, even if a newer worker goes on with it
  const manifest = run.manifest ?? worker.manifest;
  const steps = run.manifest
    ? await manager.find(StepRun, {
        where: { runId },
        order: { position: 'ASC' },
      })
    : firstSteps(manager, runId, manifest);

  const listed = new Map(manifest.steps.map((step) => [step.id, step]));
  for (const step of steps) {
    const about = listed.get(step.stepId);
    if (step.state !== StepState.READY || !about) continue;
    if (!free.includes(about.resource)) continue;

    if (!run.manifest) await manager.save(steps);
    await manager.update(Run, runId, {
      manifest: manifest as unknown as QueryDeepPartialEntity<Run>['manifest'],
      workerId: worker.id,
      state: RunState.RUNNING,
      startedAt: run.startedAt ?? NOW,
    });
    const lease = randomUUID();
    await manager.update(StepRun, step.id, {
      state: StepState.RUNNING,
      lease,
      leaseExpiresAt: IN_A_LEASE,
      tries: step.tries + 1,
      startedAt: NOW,
    });
    return {
      lease,
      runId,
      videoId: run.videoId,
      stepId: step.stepId,
      version: about.version,
      force: run.force.includes(step.stepId),
      settings: run.settings,
      answer: await openAnswer(manager, step.id),
    };
  }
  return null;
}

/** Not saved yet. */
function firstSteps(
  manager: EntityManager,
  runId: string,
  manifest: Manifest,
): StepRun[] {
  return manifest.steps.map(({ id, needs }, position) =>
    manager.create(StepRun, {
      runId,
      stepId: id,
      position,
      state: needs.length ? StepState.WAITING : StepState.READY,
    }),
  );
}

/** Progress goes with the lease: the next try begins from nothing. */
async function endLease(
  manager: EntityManager,
  { id }: StepRun,
  changes: QueryDeepPartialEntity<StepRun>,
): Promise<void> {
  await manager.update(StepRun, id, {
    lease: null,
    leaseExpiresAt: null,
    progressDone: null,
    progressTotal: null,
    progressNote: null,
    ...changes,
  });
}

/** Brings a run up to date with its steps. A cancelled run stays cancelled. */
async function settle(manager: EntityManager, runId: string): Promise<void> {
  const run = await manager.findOneByOrFail(Run, { id: runId });
  if (run.state === RunState.CANCELLED || !run.manifest) return;

  const steps = await manager.findBy(StepRun, { runId });
  for (const step of nowReady(run.manifest, steps)) {
    step.state = StepState.READY;
    await manager.update(StepRun, step.id, { state: step.state });
  }

  const state = runState(steps);
  if (state === run.state) return;
  const isFinished = [RunState.DONE, RunState.FAILED].includes(state);
  await manager.update(Run, runId, {
    state,
    finishedAt: isFinished ? NOW : null,
  });
}

/** Of a step's latest question only: one it asked again had no usable answer. */
async function openAnswer(
  manager: EntityManager,
  stepRunId: string,
): Promise<Question | null> {
  const question = await manager.findOne(Question, {
    where: { stepRunId },
    order: { createdAt: 'DESC' },
  });
  return question?.answeredAt && !question.appliedAt ? question : null;
}
