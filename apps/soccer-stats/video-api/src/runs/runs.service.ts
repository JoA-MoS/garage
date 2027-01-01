import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';

import { AccessError } from '../access/access-error';
import { FilmAccess, FilmContext } from '../access/film-access.service';
import { StatsClient } from '../access/stats-client';
import { InputError } from '../app/input-error';
import {
  GameSettings,
  isUuid,
  Question,
  Run,
  RunState,
  StepRun,
  StepState,
  UNFINISHED,
  Video,
  VideoState,
} from '../entities';
import type { ReplacedAnswer } from '../entities';
import { lockVideo } from '../videos/lock-video';
import { SettingsService } from '../videos/settings.service';
import { VideosService } from '../videos/videos.service';

import { assertObject } from './input-validation';
import { canAskAgain, removeAnswer } from './earlier-answers';
import { RunError } from './run-error';
import { RunEvents } from './run-events';
import { runState } from './run-state';

const NOW = () => 'clock_timestamp()';

/**
 * What a coach does with runs. Each method first checks the team of the run's
 * video, and says FORBIDDEN also about what does not exist.
 *
 * Each change is announced once it is committed.
 *
 * Locks are taken in the order that queue.service.ts explains.
 */
@Injectable()
export class RunsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: FilmAccess,
    private readonly stats: StatsClient,
    private readonly videos: VideosService,
    private readonly settings: SettingsService,
    private readonly events: RunEvents,
  ) {}

  async get(context: FilmContext, id: string): Promise<Run> {
    return (await this.find(context, id)).run;
  }

  /** @throws VIDEO_NOT_READY, RUN_IN_PROGRESS, or what the stats API gives */
  async start(context: FilmContext, videoId: string): Promise<Run> {
    return this.begin(context, await this.videos.get(context, videoId), []);
  }

  /** A new run that makes this step anew; the cache has the others. */
  async rerunFrom(
    context: FilmContext,
    runId: string,
    stepId: string,
  ): Promise<Run> {
    const { run, video } = await this.find(context, runId);
    // Said first, for a run in the queue has no steps yet
    if (UNFINISHED.includes(run.state)) throw new RunError('RUN_IN_PROGRESS');
    assertHasStep(run, stepId);
    return this.begin(context, video, [stepId]);
  }

  /** As `rerunFrom`, without the answer that this step has. */
  async askAgain(
    context: FilmContext,
    runId: string,
    stepId: string,
  ): Promise<Run> {
    const { run, video } = await this.find(context, runId);
    if (UNFINISHED.includes(run.state)) throw new RunError('RUN_IN_PROGRESS');
    if (!canAskAgain(stepId)) {
      throw new InputError(['stepId: this step cannot ask again']);
    }
    assertHasStep(run, stepId);
    return this.begin(context, video, [stepId], stepId);
  }

  /** A running step keeps its lease, for its worker may still be writing. */
  async cancel(context: FilmContext, id: string): Promise<Run> {
    await this.find(context, id);
    return this.change(async (manager) => {
      const run = await lockRun(manager, id);
      if (!UNFINISHED.includes(run.state)) throw new RunError('RUN_FINISHED');

      await manager.update(
        StepRun,
        {
          runId: id,
          state: In([
            StepState.WAITING,
            StepState.READY,
            StepState.RUNNING,
            StepState.NEEDS_INPUT,
          ]),
        },
        { state: StepState.CANCELLED },
      );
      await manager.update(Run, id, {
        state: RunState.CANCELLED,
        finishedAt: NOW,
      });
      return manager.findOneByOrFail(Run, { id });
    });
  }

  /** @returns the run, which goes on */
  async answer(
    context: FilmContext,
    questionId: string,
    answer: unknown,
  ): Promise<Run> {
    const question = isUuid(questionId)
      ? await this.dataSource.manager.findOne(Question, {
          where: { id: questionId },
          relations: { stepRun: true },
        })
      : null;
    if (!question?.stepRun) throw new AccessError('FORBIDDEN');
    const { id: stepRunId, runId } = question.stepRun;
    await this.find(context, runId);
    const { userId } = await this.access.viewer(context);
    // The worker checks the rest, and asks again if it can't use the answer
    assertObject('answer', answer);

    return this.change(async (manager) => {
      await lockRun(manager, runId);
      const steps = await manager.findBy(StepRun, { runId });
      const step = steps.find(({ id }) => id === stepRunId);
      const latest = await manager.findOne(Question, {
        where: { stepRunId },
        order: { createdAt: 'DESC' },
      });
      const isOpen =
        step?.state === StepState.NEEDS_INPUT &&
        latest?.id === questionId &&
        !latest.answeredAt;
      if (!isOpen) throw new RunError('QUESTION_CLOSED');

      await manager.update(Question, questionId, {
        answer: answer as QueryDeepPartialEntity<Question>['answer'],
        answeredBy: userId,
        answeredAt: NOW,
      });
      step.state = StepState.READY;
      await manager.update(StepRun, stepRunId, { state: step.state });
      await manager.update(Run, runId, { state: runState(steps) });
      return manager.findOneByOrFail(Run, { id: runId });
    });
  }

  /** Does `work` in a transaction, and announces the run that it gives. */
  private async change(
    work: (manager: EntityManager) => Promise<Run>,
  ): Promise<Run> {
    const run = await this.dataSource.transaction(work);
    this.events.changed(run.id);
    return run;
  }

  private async find(
    context: FilmContext,
    id: string,
  ): Promise<{ run: Run; video: Video }> {
    const run = isUuid(id)
      ? await this.dataSource.manager.findOneBy(Run, { id })
      : null;
    if (!run) throw new AccessError('FORBIDDEN');
    return { run, video: await this.videos.get(context, run.videoId) };
  }

  private async begin(
    context: FilmContext,
    { id: videoId, teamId }: Video,
    force: string[],
    askAgain?: string,
  ): Promise<Run> {
    // Asked before the transaction, which would else wait for the stats API
    const numbers = await this.stats.shirtNumbers(
      context.authorization ?? '',
      teamId,
    );

    return this.change(async (manager) => {
      const video = await lockVideo(manager, videoId);
      if (!video) throw new AccessError('FORBIDDEN');
      if (video.state !== VideoState.READY) {
        throw new RunError('VIDEO_NOT_READY');
      }
      // Runs of a video begin only here, so there can't come one after this
      const isInProgress = await manager.existsBy(Run, {
        videoId,
        state: In(UNFINISHED),
      });
      if (isInProgress) throw new RunError('RUN_IN_PROGRESS');

      let replaced: ReplacedAnswer | null = null;
      if (askAgain) {
        const { document } = await manager.findOneByOrFail(GameSettings, {
          videoId,
        });
        const removal = removeAnswer(askAgain, document);
        replaced = removal.replaced;
        if (replaced) {
          await this.settings.change(videoId, removal.changes, manager);
        }
      }
      const settings = await this.settings.refreshNumbers(
        videoId,
        numbers,
        manager,
      );
      const { id } = await manager.save(Run, {
        videoId,
        settings,
        force,
        replaced,
      });
      return manager.findOneByOrFail(Run, { id });
    });
  }
}

/** @throws FORBIDDEN if it has been deleted meanwhile */
async function lockRun(manager: EntityManager, id: string): Promise<Run> {
  const run = await manager.findOne(Run, {
    where: { id },
    lock: { mode: 'pessimistic_write' },
  });
  if (!run) throw new AccessError('FORBIDDEN');
  return run;
}

function assertHasStep({ manifest }: Run, stepId: string): void {
  if (!manifest?.steps.some(({ id }) => id === stepId)) {
    throw new InputError(['stepId: this run has no such step']);
  }
}
