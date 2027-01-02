import { randomUUID } from 'node:crypto';

import { DataSource, EntityManager, QueryRunner } from 'typeorm';

import {
  GameSettings,
  Question,
  Run,
  RunState,
  StepRun,
  StepState,
  Video,
  VideoState,
  Worker,
} from '../src/entities';
import type { Manifest, Resource } from '../src/entities';
import { Claim, QueueService } from '../src/runs/queue.service';
import { RunEvents } from '../src/runs/run-events';
import { SettingsService } from '../src/videos/settings.service';

import { testDatabase, waitForLocks } from './support/database';

const { WAITING, READY, RUNNING, NEEDS_INPUT, DONE, REUSED, FAILED } =
  StepState;
const { CANCELLED } = StepState;

const BOTH: Resource[] = ['cpu', 'gpu'];
const LEASE_LOST = { extensions: { code: 'LEASE_LOST' } };

const RESULT = {
  reused: false,
  cacheKey: 'key',
  outputs: [{ name: 'out.json', size: 3 }],
  measurements: { tracks: 2 },
  warnings: ['Few tracks'],
  pictures: [],
};
const QUESTION = {
  kind: 'halves',
  message: 'When was half-time?',
  pictures: ['sheet.jpg'],
  details: { agreement: 0.5 },
  proposed: { halftime_s: 1800 },
  settingsPath: 'halves',
};
const HALVES = { halftime_s: 1900, one_half: false, us_defends_first: 'left' };
const CLIPS = [{ id: 'first', label: 'Goal', start_s: 1, length_s: 5 }];

const step = (
  id: string,
  needs: string[] = [],
  resource: Resource = 'cpu',
) => ({
  id,
  label: id,
  description: '',
  needs,
  outputs: ['out.json'],
  settings: [],
  resource,
  version: 3,
});

// Fifty rounds take longer beside the other specs than Jest allows
jest.setTimeout(30_000);

describe('the film job queue', () => {
  let dataSource: DataSource;
  let stop: () => Promise<void>;
  let settings: SettingsService;
  let queue: QueueService;
  let open: QueryRunner[] = [];

  beforeAll(async () => {
    ({ dataSource, stop } = await testDatabase());
    settings = new SettingsService(dataSource);
    // live-updates.spec.ts tests what it announces
    const events = { changed: () => undefined } as unknown as RunEvents;
    queue = new QueueService(dataSource, settings, events);
  }, 120_000);

  afterAll(() => stop?.());

  beforeEach(() => dataSource.query('TRUNCATE videos, workers CASCADE'));

  // A failed test must not leave its locks to the next one
  afterEach(async () => {
    for (const runner of open) {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
    open = [];
  });

  /** Somebody else's transaction, which stays open until it is committed. */
  const begin = async (): Promise<
    EntityManager & { commit: () => Promise<void> }
  > => {
    const runner = dataSource.createQueryRunner();
    open.push(runner);
    await runner.startTransaction();
    return Object.assign(runner.manager, {
      commit: () => runner.commitTransaction(),
    });
  };

  const waiting = (count = 1) => waitForLocks(dataSource, count);

  const lockRun = (manager: EntityManager, id: string) =>
    manager.query('SELECT FROM runs WHERE id = $1 FOR UPDATE', [id]);

  const addWorker = (
    steps: Manifest['steps'] = [step('a')],
    name = 'one',
  ): Promise<Worker> =>
    queue.register(name, { schema_version: 1, steps }, BOTH);

  const addRun = async (values: Partial<Run> = {}): Promise<Run> => {
    const video = await dataSource.getRepository(Video).save({
      gameId: randomUUID(),
      teamId: randomUUID(),
      ownerId: randomUUID(),
      files: [{ key: 'part-1.mp4', size: 1, uploaded: true }],
      state: VideoState.READY,
    });
    // Without anything that has a default
    const document = {
      game_id: video.id,
      sources: ['part-1.mp4'],
      us: { display_name: 'Lions' },
      them: { display_name: 'Bears' },
    };
    await settings.save(video.id, document);
    return dataSource
      .getRepository(Run)
      .save({ videoId: video.id, settings: document, ...values });
  };

  const claim = async (worker: Worker, free = BOTH): Promise<Claim> => {
    const claimed = await queue.claim(worker.id, free);
    if (!claimed) throw new Error('There was nothing to claim');
    return claimed;
  };

  const run = (id: string) =>
    dataSource.getRepository(Run).findOneByOrFail({ id });
  const stepOf = ({ runId, stepId }: Pick<Claim, 'runId' | 'stepId'>) =>
    dataSource.getRepository(StepRun).findOneByOrFail({ runId, stepId });
  const states = async (runId: string) => {
    const steps = await dataSource
      .getRepository(StepRun)
      .find({ where: { runId }, order: { position: 'ASC' } });
    return Object.fromEntries(
      steps.map(({ stepId, state }) => [stepId, state]),
    );
  };
  const everything = async () => ({
    runs: await dataSource.query('SELECT * FROM runs ORDER BY id'),
    steps: await dataSource.query('SELECT * FROM step_runs ORDER BY id'),
    questions: await dataSource.query('SELECT * FROM questions ORDER BY id'),
    settings: await dataSource.query('SELECT * FROM game_settings ORDER BY id'),
  });
  const settingsOf = async ({ videoId }: Pick<Run, 'videoId'>) =>
    (await dataSource.getRepository(GameSettings).findOneByOrFail({ videoId }))
      .document;

  const expire = (lease: string) =>
    dataSource.query(
      `UPDATE step_runs SET "leaseExpiresAt" = now() - interval '1 second'
       WHERE lease = $1`,
      [lease],
    );
  const silence = ({ id }: Worker, seconds = 61) =>
    dataSource.query(
      `UPDATE workers SET "lastSeenAt" = now() - $2 * interval '1 second'
       WHERE id = $1`,
      [id, seconds],
    );
  /** In seconds from now, by the database's clock. */
  const leaseLeft = async (lease: string): Promise<number> => {
    const [{ left }] = await dataSource.query(
      `SELECT extract(epoch FROM "leaseExpiresAt" - clock_timestamp())::float AS left
       FROM step_runs WHERE lease = $1`,
      [lease],
    );
    return left;
  };

  /** As the coach's mutation will do it. */
  const answer = async (claimed: Claim, given: unknown = HALVES) => {
    const { id } = await stepOf(claimed);
    const [question] = await dataSource.getRepository(Question).find({
      where: { stepRunId: id },
      order: { createdAt: 'DESC' },
      take: 1,
    });
    await dataSource.getRepository(Question).save({
      ...question,
      answer: given,
      answeredBy: randomUUID(),
      answeredAt: new Date(),
    });
    await dataSource.getRepository(StepRun).update(id, { state: READY });
    await dataSource
      .getRepository(Run)
      .update(claimed.runId, { state: RunState.RUNNING });
  };
  /** As the coach's mutation will do it: a running step keeps its lease. */
  const cancel = async (
    runId: string,
    manager: EntityManager = dataSource.manager,
  ) => {
    await manager.update(Run, runId, { state: RunState.CANCELLED });
    await manager.query(
      `UPDATE step_runs SET state = 'CANCELLED' WHERE "runId" = $1
       AND state IN ('WAITING', 'READY', 'RUNNING', 'NEEDS_INPUT')`,
      [runId],
    );
  };

  const reports: [string, (lease: string) => Promise<unknown>][] = [
    ['progress', (lease) => queue.progress(lease, null)],
    ['ask', (lease) => queue.ask(lease, QUESTION)],
    ['complete', (lease) => queue.complete(lease, RESULT)],
    ['fail', (lease) => queue.fail(lease, 'Broken')],
    ['release', (lease) => queue.release(lease)],
    ['saveSettings', (lease) => queue.saveSettings(lease, { halves: HALVES })],
  ];

  describe('workers', () => {
    it('a worker that registers again stays the same one', async () => {
      const first = await addWorker([step('a')]);
      await silence(first);

      const again = await queue.register(
        'one',
        { schema_version: 1, steps: [step('b')] },
        ['cpu'],
      );

      expect(again).toMatchObject({
        id: first.id,
        manifest: { steps: [{ id: 'b' }] },
        resources: ['cpu'],
      });
      expect(again.lastSeenAt.getTime()).toBeGreaterThanOrEqual(
        first.lastSeenAt.getTime(),
      );
      expect(again.updatedAt.getTime()).toBeGreaterThan(
        first.updatedAt.getTime(),
      );
    });

    it('one without steps is refused, for its run would never end', async () => {
      await expect(addWorker([])).rejects.toMatchObject({
        extensions: { code: 'BAD_USER_INPUT' },
      });
      expect(await dataSource.getRepository(Worker).count()).toBe(0);
    });

    it('one that never registered is told so', async () => {
      await addRun();

      await expect(queue.claim(randomUUID(), BOTH)).rejects.toMatchObject({
        extensions: { code: 'UNKNOWN_WORKER' },
      });
    });

    it('is seen when it claims and when it reports', async () => {
      const worker = await addWorker();
      const seen = async () =>
        (
          await dataSource
            .getRepository(Worker)
            .findOneByOrFail({ id: worker.id })
        ).lastSeenAt.getTime();
      const recently = Date.now() - 30_000;

      await silence(worker);
      expect(await queue.claim(worker.id, BOTH)).toBeNull();
      expect(await seen()).toBeGreaterThan(recently);

      await addRun();
      const { lease } = await claim(worker);
      await silence(worker);
      await queue.progress(lease, null);
      expect(await seen()).toBeGreaterThan(recently);
    });
  });

  describe('claiming', () => {
    it("the first claim copies the worker's steps into the run", async () => {
      const worker = await addWorker([
        step('a'),
        step('b', ['a'], 'gpu'),
        step('c'),
      ]);
      const { id, videoId, settings: document } = await addRun();

      const claimed = await claim(worker);

      expect(claimed).toEqual({
        lease: expect.any(String),
        runId: id,
        videoId,
        stepId: 'a',
        version: 3,
        force: false,
        settings: document,
        answer: null,
      });
      expect(await states(id)).toEqual({ a: RUNNING, b: WAITING, c: READY });
      expect(await run(id)).toMatchObject({
        state: RunState.RUNNING,
        manifest: worker.manifest,
        workerId: worker.id,
        startedAt: expect.any(Date),
        finishedAt: null,
      });
      expect(await stepOf(claimed)).toMatchObject({
        tries: 1,
        startedAt: expect.any(Date),
      });
      const left = await leaseLeft(claimed.lease);
      expect(left).toBeGreaterThan(50);
      expect(left).toBeLessThanOrEqual(60);
    });

    it('a run keeps its steps when the worker gets new ones', async () => {
      const { id } = await addRun();
      const { lease } = await claim(await addWorker([step('a'), step('b')]));
      await queue.complete(lease, RESULT);

      const worker = await addWorker([{ ...step('b'), version: 4 }]);

      expect(await claim(worker)).toMatchObject({ stepId: 'b', version: 3 });
      expect(await states(id)).toEqual({ a: DONE, b: RUNNING });
    });

    it('two workers claiming at once never get the same step', async () => {
      const one = await addWorker([step('a')], 'one');
      const two = await addWorker([step('a')], 'two');

      for (let round = 0; round < 50; round++) {
        await addRun();
        await addRun();
        // Four at once for two steps
        const claims = await Promise.all(
          [one, two, one, two].map(({ id }) => queue.claim(id, BOTH)),
        );
        const got = claims.flatMap((claimed) => claimed ?? []);

        expect(new Set(got.map(({ runId }) => runId)).size).toBe(got.length);
        expect(got).toHaveLength(2);
        for (const { lease } of got) await queue.complete(lease, RESULT);
      }
    });

    it('two claims of one worker at once stay in one run', async () => {
      const worker = await addWorker([step('a'), step('b', [], 'gpu')]);

      for (let round = 0; round < 20; round++) {
        await addRun();
        await addRun();
        const [cpu, gpu] = await Promise.all([
          claim(worker, ['cpu']),
          claim(worker, ['gpu']),
        ]);

        expect([cpu.stepId, gpu.stepId]).toEqual(['a', 'b']);
        expect(gpu.runId).toBe(cpu.runId);
        await dataSource.query('TRUNCATE videos CASCADE');
      }
    });

    it('a claim passes over a run that another one is taking', async () => {
      const worker = await addWorker();
      const [older, newer] = [await addRun(), await addRun()];
      const other = await begin();
      await lockRun(other, older.id);

      // Ends only if it doesn't wait for the lock
      expect((await claim(worker)).runId).toBe(newer.id);
    });

    it('a claim waits for a report in its own run rather than leave it', async () => {
      const worker = await addWorker([step('a'), step('b', [], 'gpu')]);
      const { id } = await addRun();
      await addRun();
      await claim(worker, ['cpu']);
      const report = await begin();
      await lockRun(report, id);

      const claiming = claim(worker, ['gpu']);
      await waiting();
      await report.commit();

      expect(await claiming).toMatchObject({ runId: id, stepId: 'b' });
    });

    it('a cpu and a gpu step of one run overlap, two gpu steps do not', async () => {
      const worker = await addWorker([
        step('a', [], 'gpu'),
        step('b', [], 'gpu'),
        step('c'),
      ]);
      const { id } = await addRun();

      const gpu = await claim(worker);
      const cpu = await claim(worker, ['cpu']);

      expect([gpu.stepId, cpu.stepId]).toEqual(['a', 'c']);
      expect(await states(id)).toEqual({ a: RUNNING, b: READY, c: RUNNING });
      expect(await queue.claim(worker.id, [])).toBeNull();
      await queue.complete(cpu.lease, RESULT);
      expect(await queue.claim(worker.id, ['cpu'])).toBeNull();
      await queue.complete(gpu.lease, RESULT);
      expect((await claim(worker, ['gpu'])).stepId).toBe('b');
    });

    it('the older run goes first', async () => {
      const worker = await addWorker();
      const runs = [await addRun(), await addRun(), await addRun()];
      const ids = runs.map(({ id }) => id);
      // So that the order they are stored in doesn't help
      await dataSource.query(
        `UPDATE runs SET "createdAt" = now() - interval '1 day' WHERE id = $1`,
        [ids[1]],
      );

      const order: string[] = [];
      while (order.length < runs.length) {
        const { runId, lease } = await claim(worker);
        order.push(runId);
        await queue.complete(lease, RESULT);
      }

      expect(order).toEqual([ids[1], ids[0], ids[2]]);
    });

    it('a worker keeps to its run while anything in it is ready or running', async () => {
      const worker = await addWorker([step('a'), step('b'), step('c', ['b'])]);
      const { id } = await addRun();
      const older = await addRun();
      const { lease } = await claim(worker);
      await dataSource.query(
        `UPDATE runs SET "createdAt" = now() - interval '1 day' WHERE id = $1`,
        [older.id],
      );
      await queue.complete(lease, RESULT);

      const b = await claim(worker);
      expect(b).toMatchObject({ runId: id, stepId: 'b' });
      // Only running now, with nothing to claim
      expect(await queue.claim(worker.id, BOTH)).toBeNull();
      await queue.complete(b.lease, RESULT);
      const c = await claim(worker);
      expect(c).toMatchObject({ runId: id, stepId: 'c' });
      await queue.complete(c.lease, RESULT);

      expect((await run(id)).state).toBe(RunState.DONE);
      expect((await claim(worker)).runId).toBe(older.id);
    });

    it('a worker takes the next run while the first waits for the coach', async () => {
      const worker = await addWorker([step('a'), step('b', ['a'])]);
      const [first, second] = [await addRun(), await addRun()];
      const asking = await claim(worker);
      await queue.ask(asking.lease, QUESTION);
      expect((await run(first.id)).state).toBe(RunState.NEEDS_INPUT);

      const next = await claim(worker);
      expect(next.runId).toBe(second.id);

      // The answer doesn't call the worker away from the second run
      await answer(asking);
      await queue.complete(next.lease, RESULT);
      const last = await claim(worker);
      expect(last).toMatchObject({ runId: second.id, stepId: 'b' });
      await queue.complete(last.lease, RESULT);
      expect((await claim(worker)).runId).toBe(first.id);
    });

    it('nobody takes over a run whose worker is still there', async () => {
      const one = await addWorker([step('a'), step('b')], 'one');
      const two = await addWorker([step('a'), step('b')], 'two');
      const { id } = await addRun();
      const { lease } = await claim(one);
      await queue.release(lease);
      await silence(one, 55);
      expect(await queue.claim(two.id, BOTH)).toBeNull();

      await silence(one, 61);

      expect(await claim(two)).toMatchObject({ runId: id, stepId: 'a' });
      expect((await run(id)).workerId).toBe(two.id);
      expect(await queue.claim(one.id, BOTH)).toBeNull();
    });

    it('a worker that comes back while another takes its run leaves it', async () => {
      const one = await addWorker([step('a')], 'one');
      const two = await addWorker([step('a')], 'two');
      const { id } = await addRun();
      const { lease } = await claim(one);
      await queue.release(lease);
      const other = await begin();
      await lockRun(other, id);

      const claiming = queue.claim(one.id, BOTH);
      await waiting();
      await other.update(Run, id, { workerId: two.id });
      await other.commit();

      expect(await claiming).toBeNull();
    });

    it('a silent worker keeps its runs while it holds a lease', async () => {
      const one = await addWorker([step('a'), step('b')], 'one');
      const two = await addWorker([step('a'), step('b')], 'two');
      const { id } = await addRun();
      await claim(one);
      await silence(one);

      expect(await queue.claim(two.id, BOTH)).toBeNull();
      expect((await run(id)).workerId).toBe(one.id);
    });

    it('a forced step is forced again when it is claimed again', async () => {
      const worker = await addWorker([step('a'), step('b')]);
      await addRun({ force: ['a'] });

      const first = await claim(worker);
      expect(first).toMatchObject({ stepId: 'a', force: true });
      await expire(first.lease);
      const second = await claim(worker);
      expect(second).toMatchObject({ stepId: 'a', force: true });
      await queue.ask(second.lease, QUESTION);
      await answer(second);
      expect(await claim(worker)).toMatchObject({ stepId: 'a', force: true });
      expect(await claim(worker)).toMatchObject({ stepId: 'b', force: false });
    });
  });

  describe('leases', () => {
    it('an expired lease is offered again', async () => {
      const one = await addWorker([step('a')], 'one');
      const two = await addWorker([step('a')], 'two');
      const { id } = await addRun();
      const first = await claim(one);
      await queue.progress(first.lease, { done: 1, total: 4, note: 'x' });
      expect(await queue.claim(two.id, BOTH)).toBeNull();

      await expire(first.lease);
      await silence(one);
      const second = await claim(two);

      expect(second).toMatchObject({ runId: id, stepId: 'a' });
      expect(second.lease).not.toBe(first.lease);
      expect(await stepOf(second)).toMatchObject({
        tries: 2,
        progressDone: null,
        progressTotal: null,
        progressNote: null,
      });
    });

    it('the third expiry fails the step', async () => {
      const worker = await addWorker([step('a'), step('b', ['a'])]);
      const { id } = await addRun();
      for (let i = 0; i < 3; i++) await expire((await claim(worker)).lease);

      expect(await queue.claim(worker.id, BOTH)).toBeNull();

      expect(await stepOf({ runId: id, stepId: 'a' })).toMatchObject({
        state: FAILED,
        tries: 3,
        error: 'The processing machine stopped responding three times',
        lease: null,
        finishedAt: expect.any(Date),
      });
      expect(await run(id)).toMatchObject({
        state: RunState.FAILED,
        finishedAt: expect.any(Date),
      });
    });

    it.each(reports)(
      'a report after the step was handed back is refused and changes nothing (%s)',
      async (_name, report) => {
        const worker = await addWorker();
        await addRun();
        const { lease } = await claim(worker);
        await expire(lease);
        const next = await claim(worker);
        const before = await everything();

        await expect(report(lease)).rejects.toMatchObject(LEASE_LOST);

        expect(await everything()).toEqual(before);
        expect(next.lease).not.toBe(lease);
      },
    );

    it.each(reports)(
      'no lease is good for a second %s after the end',
      async (_name, report) => {
        const worker = await addWorker();
        await addRun();
        const { lease } = await claim(worker);
        await queue.complete(lease, RESULT);
        const before = await everything();

        await expect(report(lease)).rejects.toMatchObject(LEASE_LOST);

        expect(await everything()).toEqual(before);
      },
    );

    it('a report after an outage renews a lease nobody took', async () => {
      const worker = await addWorker([step('a')]);
      const { id } = await addRun();
      const claimed = await claim(worker);

      await expire(claimed.lease);
      expect(await queue.progress(claimed.lease, null)).toEqual({
        cancel: false,
      });
      expect(await leaseLeft(claimed.lease)).toBeGreaterThan(50);
      expect(await queue.claim(worker.id, BOTH)).toBeNull();

      await expire(claimed.lease);
      await queue.saveSettings(claimed.lease, { halves: HALVES });
      expect(await leaseLeft(claimed.lease)).toBeGreaterThan(50);

      await expire(claimed.lease);
      await queue.complete(claimed.lease, RESULT);
      expect(await stepOf(claimed)).toMatchObject({ state: DONE, tries: 1 });
      expect((await run(id)).state).toBe(RunState.DONE);
    });

    it('a claim leaves a lease alone that is just being renewed', async () => {
      const one = await addWorker([step('a')], 'one');
      const two = await addWorker([step('a')], 'two');
      const { id } = await addRun();
      const { lease } = await claim(one);
      await expire(lease);
      await silence(one);
      const report = await begin();
      await lockRun(report, id);

      // Ends only if it doesn't wait for the report
      expect(await queue.claim(two.id, BOTH)).toBeNull();
      await report.commit();

      expect(await queue.progress(lease, null)).toEqual({ cancel: false });
    });

    it('a report that waited while its step was handed back is refused', async () => {
      const worker = await addWorker();
      const { id } = await addRun();
      const { lease } = await claim(worker);
      const other = await begin();
      await lockRun(other, id);

      const refused = expect(
        queue.complete(lease, RESULT),
      ).rejects.toMatchObject(LEASE_LOST);
      await waiting();
      await other.query(
        `UPDATE step_runs SET lease = NULL, "leaseExpiresAt" = NULL, state = 'READY'
         WHERE lease = $1`,
        [lease],
      );
      await other.commit();

      await refused;
      expect(await states(id)).toEqual({ a: READY });
    });

    it('releasing does not use up a try', async () => {
      const worker = await addWorker();
      const { id } = await addRun();

      for (let i = 0; i < 4; i++) {
        const claimed = await claim(worker);
        expect((await stepOf(claimed)).tries).toBe(1);
        await queue.release(claimed.lease);
        expect(await stepOf(claimed)).toMatchObject({
          state: READY,
          tries: 0,
          lease: null,
          leaseExpiresAt: null,
        });
      }
      expect((await run(id)).state).toBe(RunState.RUNNING);
    });
  });

  describe('results', () => {
    it('keeps progress as it was reported, and a heartbeat leaves it', async () => {
      const worker = await addWorker();
      await addRun();
      const claimed = await claim(worker);
      expect((await stepOf(claimed)).progressDone).toBeNull();

      await queue.progress(claimed.lease, { done: 2, total: null, note: 'x' });
      await queue.progress(claimed.lease, null);

      expect(await stepOf(claimed)).toMatchObject({
        progressDone: 2,
        progressTotal: null,
        progressNote: 'x',
      });
    });

    it.each([
      [false, DONE],
      [true, REUSED],
    ])('keeps the result of a step (reused: %s)', async (reused, state) => {
      const worker = await addWorker([step('a'), step('b', ['a'])]);
      const { id } = await addRun();
      const claimed = await claim(worker);

      await queue.complete(claimed.lease, { ...RESULT, reused });

      expect(await stepOf(claimed)).toMatchObject({
        cacheKey: RESULT.cacheKey,
        outputs: RESULT.outputs,
        measurements: RESULT.measurements,
        warnings: RESULT.warnings,
        state,
        lease: null,
        leaseExpiresAt: null,
        finishedAt: expect.any(Date),
      });
      expect(await states(id)).toEqual({ a: state, b: READY });
    });

    it('two steps that end together free the step that needs both', async () => {
      const worker = await addWorker([
        step('a'),
        step('b', [], 'gpu'),
        step('c', ['a', 'b']),
      ]);
      const { id } = await addRun();
      const leases = [(await claim(worker)).lease, (await claim(worker)).lease];
      const other = await begin();
      await lockRun(other, id);

      const ending = Promise.all(
        leases.map((lease) => queue.complete(lease, RESULT)),
      );
      await waiting(2);
      await other.commit();
      await ending;

      expect(await states(id)).toEqual({ a: DONE, b: DONE, c: READY });
    });

    it('a failed step leaves independent steps running', async () => {
      const worker = await addWorker([
        step('a'),
        step('b', [], 'gpu'),
        step('needs_a', ['a']),
        step('needs_b', ['b']),
      ]);
      const { id } = await addRun();
      const [a, b] = [await claim(worker), await claim(worker, ['gpu'])];

      await queue.fail(a.lease, 'No field was found');

      expect(await stepOf(a)).toMatchObject({
        state: FAILED,
        error: 'No field was found',
        lease: null,
        finishedAt: expect.any(Date),
      });
      expect(await run(id)).toMatchObject({
        state: RunState.RUNNING,
        finishedAt: null,
      });
      await queue.complete(b.lease, RESULT);
      const last = await claim(worker);
      expect(last.stepId).toBe('needs_b');
      await queue.complete(last.lease, RESULT);

      expect(await states(id)).toEqual({
        a: FAILED,
        b: DONE,
        needs_a: WAITING,
        needs_b: DONE,
      });
      expect(await run(id)).toMatchObject({
        state: RunState.FAILED,
        finishedAt: expect.any(Date),
      });
    });
  });

  describe('questions', () => {
    /** Claimed, asked, answered and claimed again. */
    const answered = async (worker: Worker) => {
      const asking = await claim(worker);
      await queue.ask(asking.lease, QUESTION);
      await answer(asking);
      return claim(worker);
    };

    it('are kept as asked', async () => {
      const worker = await addWorker();
      const { id } = await addRun();
      const claimed = await claim(worker);

      await queue.ask(claimed.lease, QUESTION);

      const asked = await stepOf(claimed);
      expect(asked).toMatchObject({ state: NEEDS_INPUT, lease: null });
      expect(
        await dataSource
          .getRepository(Question)
          .findBy({ stepRunId: asked.id }),
      ).toMatchObject([
        { ...QUESTION, answer: null, answeredAt: null, appliedAt: null },
      ]);
      expect((await run(id)).state).toBe(RunState.NEEDS_INPUT);
      expect(await queue.claim(worker.id, BOTH)).toBeNull();
    });

    it('an answered one gives the step three new tries', async () => {
      const worker = await addWorker();
      const { id } = await addRun();
      await expire((await claim(worker)).lease);
      await expire((await claim(worker)).lease);

      const claimed = await answered(worker);

      expect((await stepOf(claimed)).tries).toBe(1);
      await expire(claimed.lease);
      await expire((await claim(worker)).lease);
      await expire((await claim(worker)).lease);
      expect(await queue.claim(worker.id, BOTH)).toBeNull();
      expect(await states(id)).toEqual({ a: FAILED });
    });

    it('an answer is offered until it is saved, and then no more', async () => {
      const worker = await addWorker();
      await addRun();

      const first = await answered(worker);
      expect(first.answer).toMatchObject({ kind: 'halves', answer: HALVES });
      // The worker dies before it saves the answer
      await expire(first.lease);
      const second = await claim(worker);
      expect(second.answer).toEqual(first.answer);
      await queue.saveSettings(second.lease, { halves: HALVES });
      // And now after that
      await expire(second.lease);
      const third = await claim(worker);

      expect(third.answer).toBeNull();
      expect(third.settings).toMatchObject({ halves: HALVES });
    });

    it('an answer is still offered after something else was saved', async () => {
      const worker = await addWorker();
      await addRun();
      const first = await answered(worker);
      await queue.saveSettings(first.lease, { clips: CLIPS });
      // As if the worker died before it could save the answer
      await expire(first.lease);

      const second = await claim(worker);

      expect(second.answer).toEqual(first.answer);
      await queue.saveSettings(second.lease, { clips: [], halves: HALVES });
      await expire(second.lease);
      expect((await claim(worker)).answer).toBeNull();
    });

    it('an answer that was no use never comes back', async () => {
      const worker = await addWorker();
      await addRun();
      const first = await answered(worker);
      await queue.ask(first.lease, { ...QUESTION, message: 'Not a time' });
      await answer(first, { halftime_s: 5 });

      const second = await claim(worker);
      expect(second.answer).toMatchObject({
        message: 'Not a time',
        answer: { halftime_s: 5 },
      });
      await queue.saveSettings(second.lease, { halves: HALVES });
      await expire(second.lease);

      expect((await claim(worker)).answer).toBeNull();
    });

    it("an answer is kept for the next run and leaves the coach's other edits alone", async () => {
      const worker = await addWorker();
      const { id, videoId, settings: document } = await addRun();
      const { lease } = await answered(worker);
      const edited = {
        ...document,
        clips: CLIPS,
        us: { display_name: 'Tigers' },
        halves: { ...HALVES, halftime_s: 1 },
      };
      await settings.save(videoId, edited);

      await queue.saveSettings(lease, { halves: HALVES });

      expect(await settingsOf({ videoId })).toEqual({
        ...edited,
        halves: HALVES,
      });
      expect((await run(id)).settings).toEqual({ ...document, halves: HALVES });
    });

    it('an answer waits for an edit that the coach is just saving', async () => {
      const worker = await addWorker();
      const { videoId, settings: document } = await addRun();
      const { lease } = await answered(worker);
      const coach = await begin();
      const edited = { ...document, clips: CLIPS };
      await settings.save(videoId, edited, coach);

      const saving = queue.saveSettings(lease, { halves: HALVES });
      await waiting();
      await coach.commit();
      await saving;

      expect(await settingsOf({ videoId })).toEqual({
        ...edited,
        halves: HALVES,
      });
    });

    it.each([
      ['a wrong value', { halves: { halftime_s: 'soon' } }],
      ['other film', { sources: ['part-2.mp4'] }],
    ])(
      'settings with %s are refused and change nothing',
      async (_, changes) => {
        const worker = await addWorker();
        await addRun();
        const { lease } = await answered(worker);
        const before = await everything();

        await expect(
          queue.saveSettings(lease, { clips: CLIPS, ...changes }),
        ).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });

        expect(await everything()).toEqual(before);
      },
    );
  });

  describe('cancelling', () => {
    it('cancel reaches the worker with its next progress report', async () => {
      const worker = await addWorker([step('a'), step('b')]);
      const { id } = await addRun();
      const claimed = await claim(worker);
      expect(await queue.progress(claimed.lease, null)).toEqual({
        cancel: false,
      });
      await cancel(id);
      await expire(claimed.lease);

      expect(await queue.progress(claimed.lease, null)).toEqual({
        cancel: true,
      });

      // deleteVideo waits for as long as the worker may still write
      expect(await leaseLeft(claimed.lease)).toBeGreaterThan(50);
      await queue.release(claimed.lease);
      expect(await stepOf(claimed)).toMatchObject({
        state: CANCELLED,
        lease: null,
        leaseExpiresAt: null,
        tries: 1,
      });
      expect((await run(id)).state).toBe(RunState.CANCELLED);
      expect(await queue.claim(worker.id, BOTH)).toBeNull();
    });

    it.each(
      reports.filter(([name]) => !['progress', 'release'].includes(name)),
    )(
      '%s on a cancelled step is refused and changes nothing',
      async (_name, report) => {
        const worker = await addWorker();
        const { id } = await addRun();
        const { lease } = await claim(worker);
        await cancel(id);
        const before = await everything();

        await expect(report(lease)).rejects.toMatchObject(LEASE_LOST);

        expect(await everything()).toEqual(before);
      },
    );

    it('a result that arrives while the coach cancels is refused', async () => {
      const worker = await addWorker();
      const { id } = await addRun();
      const { lease } = await claim(worker);
      const coach = await begin();
      await lockRun(coach, id);

      const refused = expect(
        queue.complete(lease, RESULT),
      ).rejects.toMatchObject(LEASE_LOST);
      await waiting();
      await cancel(id, coach);
      await coach.commit();

      await refused;
      expect(await states(id)).toEqual({ a: CANCELLED });
      expect((await run(id)).state).toBe(RunState.CANCELLED);
    });

    it.each([1, 3])(
      'an expired cancelled step only loses its lease (try %s)',
      async (tries) => {
        const worker = await addWorker();
        const { id } = await addRun();
        const claimed = await claim(worker);
        await dataSource
          .getRepository(StepRun)
          .update({ runId: id }, { tries });
        await cancel(id);
        await expire(claimed.lease);

        expect(await queue.claim(worker.id, BOTH)).toBeNull();

        expect(await stepOf(claimed)).toMatchObject({
          state: CANCELLED,
          lease: null,
          leaseExpiresAt: null,
          error: null,
        });
        expect((await run(id)).state).toBe(RunState.CANCELLED);
      },
    );

    it('a worker goes on with the next run after a cancel', async () => {
      const worker = await addWorker([step('a'), step('b')]);
      const [first, second] = [await addRun(), await addRun()];
      await claim(worker);
      await cancel(first.id);

      expect((await claim(worker)).runId).toBe(second.id);
    });
  });

  it.each(reports)(
    'a %s that waits while its video is deleted is refused',
    async (_name, report) => {
      const worker = await addWorker();
      const { id, videoId } = await addRun();
      const { lease } = await claim(worker);
      await expire(lease);
      const other = await begin();
      // In the order in which deleteVideo comes to the rows
      await other.query('SELECT FROM videos WHERE id = $1 FOR UPDATE', [
        videoId,
      ]);
      await lockRun(other, id);

      const refused = expect(report(lease)).rejects.toMatchObject(LEASE_LOST);
      await waiting();
      await other.delete(Video, videoId);
      await other.commit();

      await refused;
      expect(await queue.claim(worker.id, BOTH)).toBeNull();
    },
  );
});
