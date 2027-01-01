import { EntityManager, QueryRunner } from 'typeorm';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner';

import { GameSettings, Question, Run, StepRun, Worker } from '../src/entities';

import { waitForLocks } from './support/database';
import {
  COACH,
  HALVES,
  manifest,
  QUESTION,
  RESULT,
  step,
  WORKER,
} from './support/run-operations';
import { OWNER, startVideoApi, VideoApi } from './support/video-api';

const CLIPS = [{ id: 'first', label: 'Goal', start_s: 1, length_s: 5 }];
const refusedWith = (code: string) => ({ error: { code } });

jest.setTimeout(30_000);

describe('runs', () => {
  let api: VideoApi;
  let open: QueryRunner[] = [];

  beforeAll(async () => {
    api = await startVideoApi();
  }, 120_000);
  afterAll(() => api?.stop());

  beforeEach(() => api.database.query('TRUNCATE videos, workers CASCADE'));
  afterEach(async () => {
    jest.restoreAllMocks();
    api.stats.status = 200;
    api.stats.silent = false;
    api.numbers = ['7', '12'];
    // A failed test must not leave its locks to the next one
    for (const runner of open) {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
    open = [];
  });

  const start = async (videoId: string) => {
    const { startRun, message } = await api.graphql(COACH.startRun, {
      videoId,
    });
    if (!startRun) throw new Error(message);
    return startRun;
  };
  const read = async (id: string) => (await api.graphql(COACH.run, { id })).run;
  const cancel = (id: string) => api.graphql(COACH.cancelRun, { id });
  const answer = (id: string, given: unknown = HALVES) =>
    api.graphql(COACH.answerQuestion, { id, answer: given });
  const rerun = (runId: string, stepId: string) =>
    api.graphql(COACH.rerunFrom, { runId, stepId });
  const settingsOf = async (id: string) =>
    (await api.graphql(COACH.video, { id })).video.settings;
  const save = (videoId: string, document: unknown, basedOn: number) =>
    api.graphql(COACH.saveSettings, { videoId, document, basedOn });
  const stored = (id: string) =>
    api.database.getRepository(Run).findOneByOrFail({ id });
  const countRuns = () => api.database.getRepository(Run).count();

  const register = async (...steps: ReturnType<typeof step>[]) =>
    (
      await api.worker(WORKER.registerWorker, {
        name: 'one',
        manifest: manifest(...steps),
        resources: ['cpu', 'gpu'],
      })
    ).registerWorker;
  const claim = async (workerId: string) =>
    (await api.worker(WORKER.claimStep, { workerId, free: ['cpu', 'gpu'] }))
      .claimStep;
  const complete = (lease: string) =>
    api.worker(WORKER.completeStep, { lease, result: RESULT });
  const ask = (lease: string, question: object = QUESTION) =>
    api.worker(WORKER.askQuestion, { lease, question });

  /** A run of one step, which has asked its question. */
  const askedRun = async () => {
    const videoId = await api.readyVideo();
    const workerId = await register(step('halves'));
    const { id } = await start(videoId);
    const { lease } = await claim(workerId);
    await ask(lease);
    const run = await read(id);
    return { videoId, workerId, run, question: run.steps[0].question };
  };

  /** Somebody else's transaction, which holds a row. */
  const hold = async (
    table: 'videos' | 'runs',
    id: string,
  ): Promise<EntityManager & { commit: () => Promise<void> }> => {
    const runner = api.database.createQueryRunner();
    open.push(runner);
    await runner.startTransaction();
    await runner.query(`SELECT FROM ${table} WHERE id = $1 FOR UPDATE`, [id]);
    return Object.assign(runner.manager, {
      commit: () => runner.commitTransaction(),
    });
  };

  describe('startRun', () => {
    it('a run copies its settings', async () => {
      const videoId = await api.readyVideo();
      const { id } = await start(videoId);
      const { version, document } = await settingsOf(videoId);
      const copy = (await stored(id)).settings;
      expect(copy).toEqual(document);

      const edited = { ...document, clips: CLIPS };
      expect(await save(videoId, edited, version)).toMatchObject({
        saveSettings: { document: edited },
      });

      expect((await stored(id)).settings).toEqual(copy);
    });

    it('editing settings never changes a finished run', async () => {
      const videoId = await api.readyVideo();
      const workerId = await register(step('a'));
      const { id } = await start(videoId);
      await complete((await claim(workerId)).lease);
      const before = await stored(id);
      expect(before.state).toBe('DONE');

      const { version, document } = await settingsOf(videoId);
      await save(videoId, { ...document, clips: CLIPS }, version);

      expect(await stored(id)).toEqual(before);
    });

    it('waits in the queue, without steps until a worker takes it', async () => {
      const videoId = await api.readyVideo();

      expect(await start(videoId)).toEqual({
        id: expect.any(String),
        videoId,
        state: 'QUEUED',
        createdAt: expect.any(String),
        startedAt: null,
        finishedAt: null,
        waitingForWorker: true,
        steps: [],
      });
    });

    it('takes the shirt numbers from the roster as it is now', async () => {
      const videoId = await api.readyVideo();
      const before = await settingsOf(videoId);
      // 100 is more than the pipeline reads
      api.numbers = ['3', '100', '44'];

      const { id } = await start(videoId);

      const after = await settingsOf(videoId);
      expect(after.document).toEqual({
        ...before.document,
        us: { ...before.document.us, numbers: [3, 44] },
      });
      expect((await stored(id)).settings).toEqual(after.document);
    });

    it.each([[[]], [['100', 'GK']]])(
      'keeps the shirt numbers it has if the roster gives none: %j',
      async (roster) => {
        const videoId = await api.readyVideo();
        const before = await settingsOf(videoId);
        expect(before.document.us.numbers).toEqual([7, 12]);
        api.numbers = roster;

        const { id } = await start(videoId);

        expect(await settingsOf(videoId)).toEqual(before);
        expect((await stored(id)).settings).toEqual(before.document);
      },
    );

    it('leaves a page that is open usable if the numbers are the same', async () => {
      const videoId = await api.readyVideo();
      const { version, document } = await settingsOf(videoId);
      // Stats gives them in any order
      api.numbers = ['12', '7'];

      await start(videoId);

      expect(await save(videoId, document, version)).toHaveProperty(
        'saveSettings',
      );
    });

    it('works with settings that leave out all they may', async () => {
      const videoId = await api.readyVideo();
      const document = {
        game_id: videoId,
        sources: ['part-1.mp4'],
        us: { display_name: 'Lions' },
        them: { display_name: 'Bears' },
      };
      await api.database
        .getRepository(GameSettings)
        .update({ videoId }, { document });

      const { id } = await start(videoId);

      expect((await stored(id)).settings).toEqual({
        ...document,
        us: { display_name: 'Lions', numbers: [7, 12] },
      });
    });

    it('is refused for film that has not arrived', async () => {
      const { video } = await api.create(Buffer.from('film'));

      expect(
        await api.graphql(COACH.startRun, { videoId: video.id }),
      ).toMatchObject(refusedWith('VIDEO_NOT_READY'));
      expect(await countRuns()).toBe(0);
    });

    it.each(['QUEUED', 'RUNNING', 'NEEDS_INPUT'])(
      'is refused while a run is %s',
      async (state) => {
        const videoId = await api.readyVideo();
        const { id } = await start(videoId);
        await api.database.query('UPDATE runs SET state = $1', [state]);

        expect(await api.graphql(COACH.startRun, { videoId })).toMatchObject(
          refusedWith('RUN_IN_PROGRESS'),
        );
        await cancel(id);
        expect((await start(videoId)).id).not.toBe(id);
      },
    );

    it('two clicks make one run', async () => {
      const videoId = await api.readyVideo();
      const other = await hold('videos', videoId);

      const clicks = [1, 2].map(() => api.graphql(COACH.startRun, { videoId }));
      await waitForLocks(api.database, 2);
      await other.commit();

      const answers = await Promise.all(clicks);
      expect(answers.filter(({ startRun }) => startRun)).toHaveLength(1);
      expect(answers.find(({ error }) => error)).toMatchObject(
        refusedWith('RUN_IN_PROGRESS'),
      );
      expect(await countRuns()).toBe(1);
    });

    it('creates nothing, and holds no lock, while stats gives no answer', async () => {
      const videoId = await api.readyVideo();
      const { requests } = api.stats;
      const before = requests.length;
      api.stats.silent = true;

      const starting = api.graphql(COACH.startRun, { videoId });
      while (requests.length === before) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const [{ transactions }] = await api.database.query(
        `SELECT count(*)::int AS transactions FROM pg_stat_activity
         WHERE datname = current_database() AND state LIKE 'idle in transaction%'`,
      );

      expect(transactions).toBe(0);
      expect(await starting).toMatchObject({
        ...refusedWith('SERVICE_UNAVAILABLE'),
        message: 'Another service gave no answer. Please try again.',
      });
      expect(await countRuns()).toBe(0);
    });
  });

  describe('steps', () => {
    it('are described by the list the run began with', async () => {
      const videoId = await api.readyVideo();
      const workerId = await register(step('a'), step('b', ['a'], 'gpu'));
      const { id } = await start(videoId);
      const { lease } = await claim(workerId);

      const running = await read(id);
      expect(running).toMatchObject({
        state: 'RUNNING',
        startedAt: expect.any(String),
        waitingForWorker: false,
      });
      expect(running.steps).toEqual([
        {
          id: expect.any(String),
          stepId: 'a',
          label: 'The a',
          description: 'Makes the a',
          needs: [],
          resource: 'cpu',
          state: 'RUNNING',
          progress: null,
          duration: null,
          expectedSeconds: null,
          warnings: [],
          error: null,
          pictures: [],
          measurements: null,
          question: null,
        },
        expect.objectContaining({
          stepId: 'b',
          needs: ['a'],
          resource: 'gpu',
          state: 'WAITING',
        }),
      ]);

      await complete(lease);
      const { steps } = await read(id);
      expect(steps[0]).toMatchObject({
        state: 'DONE',
        duration: expect.any(Number),
        warnings: ['Few tracks'],
        measurements: { tracks: 2, error: null },
      });
      expect(steps[0].duration).toBeGreaterThan(0);
      expect(steps[1]).toMatchObject({ state: 'READY' });

      const second = await claim(workerId);
      await api.worker(WORKER.failStep, {
        lease: second.lease,
        error: 'No ball',
      });
      expect(await read(id)).toMatchObject({
        state: 'FAILED',
        finishedAt: expect.any(String),
        steps: [{}, { state: 'FAILED', error: 'No ball' }],
      });
    });

    describe('pictures', () => {
      const PICTURES = ['sheet.jpg', 'gone.jpg'];
      const withSheet = {
        ...RESULT,
        outputs: [...RESULT.outputs, { name: 'sheet.jpg', size: 3 }],
      };
      const running = async () => {
        const videoId = await api.readyVideo();
        const workerId = await register(step('a', [], 'cpu', PICTURES));
        const { id } = await start(videoId);
        const { lease } = await claim(workerId);
        return { videoId, id, lease };
      };

      it.each([false, true])(
        'of a finished step are links to those it made, reused or not (%s)',
        async (reused) => {
          const { videoId, id, lease } = await running();
          expect((await read(id)).steps[0].pictures).toEqual([]);

          await api.worker(WORKER.completeStep, {
            lease,
            result: { ...withSheet, reused },
          });

          const { steps } = await read(id);
          expect(steps[0].pictures).toEqual([
            expect.stringContaining(`/film/media/${videoId}/a/sheet.jpg?`),
          ]);
        },
      );

      it.each([false, true])(
        'drawn of the result come after those, reused or not (%s)',
        async (reused) => {
          const { videoId, id, lease } = await running();
          await api.worker(WORKER.completeStep, {
            lease,
            result: {
              ...withSheet,
              reused,
              pictures: ['pictures/1.jpg', 'pictures/2.jpg'],
            },
          });

          const { steps } = await read(id);
          expect(steps[0].pictures).toEqual(
            ['a/sheet.jpg', 'a/pictures/1.jpg', 'a/pictures/2.jpg'].map(
              (path) =>
                expect.stringContaining(`/film/media/${videoId}/${path}?`),
            ),
          );
        },
      );

      it.each([
        'pictures/made.json',
        'pictures/0.jpg',
        'pictures/../out.json',
        '../b/pictures/1.jpg',
        'sheet.jpg',
      ])('are refused under another name: %s', async (name) => {
        const { id, lease } = await running();
        expect(
          await api.worker(WORKER.completeStep, {
            lease,
            result: { ...withSheet, reused: false, pictures: [name] },
          }),
        ).toMatchObject(refusedWith('BAD_USER_INPUT'));
        expect((await read(id)).steps[0].state).toBe('RUNNING');
      });

      it('of a failed step are none', async () => {
        const { id, lease } = await running();
        await api.worker(WORKER.failStep, { lease, error: 'No field' });

        expect((await read(id)).steps[0]).toMatchObject({
          state: 'FAILED',
          pictures: [],
        });
      });
    });

    describe('expected time', () => {
      const MINUTE = 1800; // frames
      const STEPS = [step('prepare'), step('a', ['prepare'])];

      /** A run whose steps end, with `a` after this many seconds. */
      const finished = async (
        seconds: number,
        frames: number | null,
        { state = 'DONE', steps = STEPS } = {},
      ) => {
        const workerId = await register(...steps);
        const { id } = await start(await api.readyVideo());
        const first = await claim(workerId);
        await api.worker(WORKER.completeStep, {
          lease: first.lease,
          result: { ...RESULT, measurements: frames ? { frames } : {} },
        });
        await complete((await claim(workerId)).lease);
        await api.database.query(
          `UPDATE step_runs SET state = $2,
             "startedAt" = "finishedAt" - $3 * interval '1 second'
           WHERE "runId" = $1 AND "stepId" = 'a'`,
          [id, state, seconds],
        );
      };
      /** Of `a`, in a new run of a film of two minutes. */
      const expected = async (frames = 2 * MINUTE, steps = STEPS) => {
        const workerId = await register(...steps);
        const { id } = await start(await api.readyVideo());
        const { lease } = await claim(workerId);
        const before = (await read(id)).steps[1].expectedSeconds;
        await api.worker(WORKER.completeStep, {
          lease,
          result: { ...RESULT, measurements: { frames } },
        });
        const after = (await read(id)).steps[1].expectedSeconds;
        await cancel(id);
        return { before, after };
      };

      it('is the median of the last three, for as long a film', async () => {
        await finished(9000, MINUTE);
        await finished(10, MINUTE);
        await finished(400, 10 * MINUTE); // 40 a minute
        await finished(60, 2 * MINUTE); // 30 a minute
        const { before, after } = await expected();
        expect(before).toBeNull();
        expect(after).toBeCloseTo(60, 3);
      });

      it.each(['REUSED', 'FAILED', 'CANCELLED'])(
        'does not count a step that is %s',
        async (state) => {
          await finished(10, MINUTE, { state });
          expect((await expected()).after).toBeNull();
        },
      );

      it('does not count a film of unknown length, or another version', async () => {
        await finished(10, null);
        await finished(10, MINUTE, {
          steps: [STEPS[0], { ...STEPS[1], version: 2 }],
        });
        expect((await expected()).after).toBeNull();
      });

      it('is asked of the database once for a list of runs', async () => {
        await finished(10, MINUTE);
        const videoId = await api.readyVideo();
        const workerId = await register(...STEPS);
        for (let i = 0; i < 3; i++) {
          const { id } = await start(videoId);
          await api.worker(WORKER.completeStep, {
            lease: (await claim(workerId)).lease,
            result: { ...RESULT, measurements: { frames: MINUTE } },
          });
          await cancel(id);
        }

        const query = jest.spyOn(PostgresQueryRunner.prototype, 'query');
        const { video } = await api.graphql(COACH.video, { id: videoId });
        const asked = query.mock.calls.filter(([sql]) =>
          sql.includes('percentile_cont'),
        );
        query.mockRestore();

        expect(asked).toHaveLength(1);
        for (const { steps } of video.runs) {
          expect(steps[1].expectedSeconds).toBeCloseTo(10, 3);
        }
        expect(video.runs).toHaveLength(3);
      });
    });

    it('steps have no invented progress', async () => {
      const videoId = await api.readyVideo();
      const workerId = await register(step('a'));
      const { id } = await start(videoId);
      const { lease } = await claim(workerId);
      const progressOf = async () => (await read(id)).steps[0].progress;
      const report = (progress?: object) =>
        api.worker(WORKER.reportProgress, { lease, progress });

      expect(await report()).toEqual({ reportProgress: { cancel: false } });
      expect(await progressOf()).toBeNull();

      await report({ done: 3 });
      expect(await progressOf()).toEqual({ done: 3, total: null, note: '' });

      await report({ done: 4, total: 9.5, note: 'frames' });
      expect(await progressOf()).toEqual({
        done: 4,
        total: 9.5,
        note: 'frames',
      });

      // Now it no longer knows the total
      await report({ done: 5 });
      expect(await progressOf()).toEqual({ done: 5, total: null, note: '' });
    });

    it.each([
      ['QUEUED', true],
      ['RUNNING', true],
      ['NEEDS_INPUT', false],
      ['DONE', false],
      ['CANCELLED', false],
    ])('a %s run waits for a silent worker: %s', async (state, waits) => {
      const videoId = await api.readyVideo();
      const { id } = await start(videoId);
      await api.database.query('UPDATE runs SET state = $1', [state]);
      const isWaiting = async () => (await read(id)).waitingForWorker;
      expect(await isWaiting()).toBe(waits);

      const workerId = await register(step('a'));
      const seenAgo = (seconds: number) =>
        api.database.getRepository(Worker).update(workerId, {
          lastSeenAt: () => `now() - interval '${seconds} seconds'`,
        });
      await seenAgo(50);
      expect(await isWaiting()).toBe(false);
      await seenAgo(61);
      expect(await isWaiting()).toBe(waits);
    });
  });

  describe('a video', () => {
    it('lists its runs, the latest first', async () => {
      const videoId = await api.readyVideo();
      const other = await start(await api.readyVideo());
      const first = await start(videoId);
      await cancel(first.id);
      const second = await start(videoId);

      const { video } = await api.graphql(COACH.video, { id: videoId });
      const ids = video.runs.map(({ id }: { id: string }) => id);
      expect(ids).toEqual([second.id, first.id]);
      expect(ids).not.toContain(other.id);
    });

    it('takes as many queries for ten runs as for one', async () => {
      const videoId = await api.readyVideo();
      const workerId = await register(step('a'), step('b'), step('c'));
      const askedAgain = async () => {
        await start(videoId);
        for (let i = 0; i < 3; i++) await ask((await claim(workerId)).lease);
      };
      const count = async () => {
        const query = jest.spyOn(PostgresQueryRunner.prototype, 'query');
        const { video } = await api.graphql(COACH.video, { id: videoId });
        const queries = query.mock.calls.length;
        query.mockRestore();
        for (const { steps } of video.runs) {
          expect(steps).toHaveLength(3);
          expect(steps[2].question).not.toBeNull();
        }
        return { runs: video.runs.length, queries };
      };

      await askedAgain();
      const one = await count();
      for (let i = 0; i < 9; i++) {
        await api.database.query(`UPDATE runs SET state = 'DONE'`);
        await askedAgain();
      }

      expect(one.runs).toBe(1);
      expect(await count()).toEqual({ runs: 10, queries: one.queries });
    });
  });

  describe('cancelRun', () => {
    it('cancelling a queued run ends it at once', async () => {
      const { id } = await start(await api.readyVideo());

      expect(await cancel(id)).toMatchObject({
        cancelRun: { state: 'CANCELLED', finishedAt: expect.any(String) },
      });
      expect(await claim(await register(step('a')))).toBeNull();
    });

    it('ends every step that has not ended, and keeps the lease', async () => {
      const videoId = await api.readyVideo();
      const workerId = await register(
        ...['done', 'asks', 'runs', 'ready'].map((id) => step(id)),
        step('waits', ['asks']),
      );
      const { id } = await start(videoId);
      await complete((await claim(workerId)).lease);
      await ask((await claim(workerId)).lease);
      const { lease } = await claim(workerId);
      const running = () =>
        api.database.getRepository(StepRun).findOneByOrFail({ lease });
      const { leaseExpiresAt } = await running();

      const { cancelRun } = await cancel(id);

      expect(
        cancelRun.steps.map(({ state }: { state: string }) => state),
      ).toEqual(['DONE', ...Array(4).fill('CANCELLED')]);
      expect((await running()).leaseExpiresAt).toEqual(leaseExpiresAt);
      expect(await api.worker(WORKER.reportProgress, { lease })).toEqual({
        reportProgress: { cancel: true },
      });
      expect(await complete(lease)).toMatchObject(refusedWith('LEASE_LOST'));
    });

    it.each(['DONE', 'FAILED', 'CANCELLED'])(
      'is refused for a run that is %s',
      async (state) => {
        const { id } = await start(await api.readyVideo());
        await api.database.query('UPDATE runs SET state = $1', [state]);

        expect(await cancel(id)).toMatchObject(refusedWith('RUN_FINISHED'));
        expect((await stored(id)).state).toBe(state);
      },
    );

    it('waits for a report, and sees what it changed', async () => {
      const { id } = await start(await api.readyVideo());
      const report = await hold('runs', id);
      const cancelling = cancel(id);
      await waitForLocks(api.database);
      await report.query(`UPDATE runs SET state = 'DONE'`);
      await report.commit();

      expect(await cancelling).toMatchObject(refusedWith('RUN_FINISHED'));
    });
  });

  describe('answerQuestion', () => {
    it('shows the question with links to its pictures', async () => {
      const { videoId, run, question } = await askedRun();

      expect(run.state).toBe('NEEDS_INPUT');
      expect(question).toEqual({
        id: expect.any(String),
        kind: 'halves',
        message: 'When was half-time?',
        pictures: [
          expect.stringMatching(
            `^/api/film/media/${videoId}/halves/question/sheet\\.jpg\\?.*signature=`,
          ),
        ],
        details: { agreement: 0.5 },
        proposed: { halftime_s: 1800 },
        previous: null,
        answer: null,
        answeredAt: null,
      });
      // Not refused: only the picture itself is missing here
      expect((await fetch(api.url + question.pictures[0])).status).toBe(404);
    });

    it('keeps the answer as given, and by whom, and goes on', async () => {
      const { workerId, question } = await askedRun();
      const given = { any: ['shape', 1, null], halftime_s: 5 };

      const { answerQuestion } = await answer(question.id, given);

      expect(answerQuestion).toMatchObject({
        state: 'RUNNING',
        steps: [
          {
            state: 'READY',
            question: { answer: given, answeredAt: expect.any(String) },
          },
        ],
      });
      expect(
        await api.database
          .getRepository(Question)
          .findOneByOrFail({ id: question.id }),
      ).toMatchObject({ answer: given, answeredBy: OWNER, appliedAt: null });
      expect((await claim(workerId)).answer).toEqual({
        ...QUESTION,
        answer: given,
      });
    });

    it('is refused a second time', async () => {
      const { question } = await askedRun();
      await answer(question.id);

      expect(await answer(question.id, { halftime_s: 1 })).toMatchObject(
        refusedWith('QUESTION_CLOSED'),
      );
      expect(
        await api.database.getRepository(Question).findOneBy({
          id: question.id,
        }),
      ).toMatchObject({ answer: HALVES });
    });

    it('takes one of two answers given at once', async () => {
      const { run, question } = await askedRun();
      const other = await hold('runs', run.id);
      const both = [1, 2].map((halftime_s) =>
        answer(question.id, { halftime_s }),
      );
      await waitForLocks(api.database, 2);
      await other.commit();

      const answers = await Promise.all(both);
      expect(answers.filter(({ error }) => error)).toEqual([
        expect.objectContaining({
          error: expect.objectContaining({ code: 'QUESTION_CLOSED' }),
        }),
      ]);
    });

    it('is refused for a question that was asked again', async () => {
      const { workerId, run, question } = await askedRun();
      await answer(question.id);
      await ask((await claim(workerId)).lease);
      // As if it had never been answered
      await api.database
        .getRepository(Question)
        .update(question.id, { answeredAt: null });

      expect(await answer(question.id)).toMatchObject(
        refusedWith('QUESTION_CLOSED'),
      );
      const [{ question: latest }] = (await read(run.id)).steps;
      expect(latest.id).not.toBe(question.id);
      expect(await answer(latest.id)).toHaveProperty('answerQuestion');
    });

    it('is refused after a cancel', async () => {
      const { run, question } = await askedRun();
      await cancel(run.id);

      expect(await answer(question.id)).toMatchObject(
        refusedWith('QUESTION_CLOSED'),
      );
      expect((await stored(run.id)).state).toBe('CANCELLED');
    });

    it.each([['text'], [3], [[1, 2]]])(
      'refuses an answer that is no object: %j',
      async (given) => {
        const { question } = await askedRun();

        expect(await answer(question.id, given)).toMatchObject({
          error: {
            code: 'BAD_USER_INPUT',
            problems: ['answer: must be an object'],
          },
        });
      },
    );

    it('refuses text that Postgres cannot keep', async () => {
      const { question } = await askedRun();

      for (const text of ['\u0000', '\ud800']) {
        expect(await answer(question.id, { text })).toMatchObject(
          refusedWith('BAD_USER_INPUT'),
        );
      }
      // Not the character, but its escape sequence written out
      expect(await answer(question.id, { text: '\\u0000' })).toHaveProperty(
        'answerQuestion',
      );
    });
  });

  describe('rerunFrom', () => {
    it('forces that step, with the settings as they are now', async () => {
      const { videoId, workerId, run, question } = await askedRun();
      await answer(question.id);
      const { lease } = await claim(workerId);
      await api.worker(WORKER.saveRunSettings, {
        lease,
        changes: { halves: HALVES },
      });
      await complete(lease);
      api.numbers = ['9'];

      const { rerunFrom } = await rerun(run.id, 'halves');

      expect(rerunFrom).toMatchObject({ videoId, state: 'QUEUED', steps: [] });
      expect(rerunFrom.id).not.toBe(run.id);
      expect(await stored(rerunFrom.id)).toMatchObject({
        force: ['halves'],
        settings: { halves: HALVES, us: { numbers: [9] } },
      });
      expect(await claim(workerId)).toMatchObject({
        runId: rerunFrom.id,
        stepId: 'halves',
        force: true,
      });
    });

    it('is refused for a step that the run did not have', async () => {
      const { run } = await askedRun();
      await cancel(run.id);

      expect(await rerun(run.id, 'ball')).toMatchObject(
        refusedWith('BAD_USER_INPUT'),
      );
      expect(await countRuns()).toBe(1);
    });

    it('is refused for a run that never began', async () => {
      const { id } = await start(await api.readyVideo());
      // Not begun yet, which is no fault of the step's name
      expect(await rerun(id, 'a')).toMatchObject(
        refusedWith('RUN_IN_PROGRESS'),
      );
      await cancel(id);

      expect(await rerun(id, 'a')).toMatchObject(refusedWith('BAD_USER_INPUT'));
    });

    it('is refused while a run is not finished', async () => {
      const { run } = await askedRun();

      expect(await rerun(run.id, 'halves')).toMatchObject(
        refusedWith('RUN_IN_PROGRESS'),
      );
      expect(await countRuns()).toBe(1);
    });
  });

  describe('askAgain', () => {
    const FIELD = {
      length_m: 70,
      width_m: 45,
      snap_lines: ['touchlines'],
      marks: { c_nl: { x: 94, y: 341 } },
      marks_panorama: 'panorama-1',
    };
    const KITS = {
      groups: [{ id: 0, means: 'us' }],
      groups_proposal: 'proposal-1',
    };
    const askAgain = (runId: string, stepId: string) =>
      api.graphql(COACH.askAgain, { runId, stepId });

    /** A finished run of a game whose questions were answered. */
    const answered = async () => {
      const videoId = await api.readyVideo();
      const { version, document } = await settingsOf(videoId);
      const before = { ...document, field: FIELD, ...KITS, group_splits: [2] };
      const { message } = await save(videoId, before, version);
      if (message) throw new Error(message);
      const steps = ['field', 'groups', 'halves'];
      const workerId = await register(...steps.map((id) => step(id)));
      const { id } = await start(videoId);
      for (const _ of steps) await complete((await claim(workerId)).lease);
      return {
        videoId,
        workerId,
        id,
        before: (await settingsOf(videoId)).document,
      };
    };
    /** Takes steps until this one, which asks. */
    const askAt = async (workerId: string, stepId: string) => {
      for (;;) {
        const { lease, stepId: id, runId } = await claim(workerId);
        if (id !== stepId) await complete(lease);
        else {
          await ask(lease, { ...QUESTION, settingsPath: stepId });
          const { steps } = await read(runId);
          return steps.find((one: { stepId: string }) => one.stepId === stepId)
            .question;
        }
      }
    };

    it.each([
      ['field', { field: { ...FIELD, marks: {}, marks_panorama: null } }],
      ['groups', { groups: [] }],
    ])('takes out the answer of %s and keeps the rest', async (id, changed) => {
      const game = await answered();

      const { askAgain: run } = await askAgain(game.id, id);

      const { document } = await settingsOf(game.videoId);
      expect(document).toEqual({ ...game.before, ...changed });
      expect(run).toMatchObject({ videoId: game.videoId, state: 'QUEUED' });
      expect(await stored(run.id)).toMatchObject({
        force: [id],
        settings: document,
      });
    });

    it.each([
      ['field', FIELD],
      ['groups', KITS],
    ])(
      'offers the earlier answer of %s, as long as needed',
      async (id, given) => {
        const game = await answered();
        const { askAgain: run } = await askAgain(game.id, id);
        expect((await askAt(game.workerId, id)).previous).toEqual(given);

        // It is not in the settings any more, whatever begins the next run
        await cancel(run.id);
        const again = (await askAgain(run.id, id)).askAgain;
        expect((await askAt(game.workerId, id)).previous).toEqual(given);
        await cancel(again.id);
        await start(game.videoId);
        expect((await askAt(game.workerId, id)).previous).toEqual(given);
      },
    );

    it('offers nothing for another step, video or an earlier run', async () => {
      const first = await answered();
      const videoId = await api.readyVideo();
      const { id: asked } = await start(videoId);
      expect((await askAt(first.workerId, 'field')).previous).toBeNull();
      await cancel(asked);

      await askAgain(first.id, 'groups');
      expect((await askAt(first.workerId, 'field')).previous).toBeNull();
      expect((await read(asked)).steps[0].question.previous).toBeNull();
    });

    it('is refused for what is not asked about, and while a run goes on', async () => {
      const { id, videoId, before } = await answered();
      for (const stepId of ['halves', 'tracks', '']) {
        expect(await askAgain(id, stepId)).toMatchObject(
          refusedWith('BAD_USER_INPUT'),
        );
      }
      const { id: next } = await start(videoId);
      for (const runId of [id, next]) {
        expect(await askAgain(runId, 'field')).toMatchObject(
          refusedWith('RUN_IN_PROGRESS'),
        );
      }
      expect((await settingsOf(videoId)).document).toEqual(before);
    });

    it('is refused for a run that did not have that step', async () => {
      const videoId = await api.readyVideo();
      const { version, document } = await settingsOf(videoId);
      await save(videoId, { ...document, field: FIELD, ...KITS }, version);
      const { document: before } = await settingsOf(videoId);
      const workerId = await register(step('ball'));
      const { id } = await start(videoId);
      await complete((await claim(workerId)).lease);

      for (const stepId of ['field', 'groups']) {
        expect(await askAgain(id, stepId)).toMatchObject(
          refusedWith('BAD_USER_INPUT'),
        );
      }
      expect((await settingsOf(videoId)).document).toEqual(before);
      expect(await countRuns()).toBe(1);
    });

    it('changes nothing while stats gives no answer', async () => {
      const { id, videoId, before } = await answered();
      api.stats.status = 500;
      const refusal = await askAgain(id, 'field');
      api.stats.status = 200;

      expect(refusal).toMatchObject(refusedWith('SERVICE_UNAVAILABLE'));
      expect((await settingsOf(videoId)).document).toEqual(before);
      expect(await countRuns()).toBe(1);
    });
  });

  describe('saveSettings', () => {
    it('gives the new version, to save again with', async () => {
      const videoId = await api.readyVideo();
      const { version, document } = await settingsOf(videoId);
      const edited = { ...document, clips: CLIPS };

      const { saveSettings } = await save(videoId, edited, version);

      expect(saveSettings).toEqual(await settingsOf(videoId));
      expect(saveSettings.document).toEqual(edited);
      expect(
        await save(videoId, document, saveSettings.version),
      ).toHaveProperty('saveSettings');
    });

    it('is refused on a page that is older than a saved answer', async () => {
      const { videoId, workerId, question } = await askedRun();
      const page = await settingsOf(videoId);
      await answer(question.id);
      const { lease } = await claim(workerId);
      await api.worker(WORKER.saveRunSettings, {
        lease,
        changes: { halves: HALVES },
      });

      expect(
        await save(videoId, { ...page.document, clips: CLIPS }, page.version),
      ).toMatchObject(refusedWith('SETTINGS_CHANGED'));

      expect((await settingsOf(videoId)).document).toEqual({
        ...page.document,
        halves: HALVES,
      });
    });

    it.each(['coach', 'worker'])(
      'loses no answer when both save at once, the %s first',
      async (first) => {
        const { videoId, workerId, question } = await askedRun();
        const { version, document } = await settingsOf(videoId);
        await answer(question.id);
        const { lease } = await claim(workerId);
        const saves: Record<string, () => Promise<unknown>> = {
          coach: () => save(videoId, { ...document, clips: CLIPS }, version),
          worker: () =>
            api.worker(WORKER.saveRunSettings, {
              lease,
              changes: { halves: HALVES },
            }),
        };
        const second = first === 'coach' ? 'worker' : 'coach';

        // Postgres lets those who wait for a row have it in turn
        const other = await hold('videos', videoId);
        const saving = { [first]: saves[first]() };
        await waitForLocks(api.database, 1);
        saving[second] = saves[second]();
        await waitForLocks(api.database, 2);
        await other.commit();

        expect(await saving['worker']).toEqual({ saveRunSettings: true });
        expect(await saving['coach']).toMatchObject(
          first === 'coach'
            ? { saveSettings: { version: version + 1 } }
            : refusedWith('SETTINGS_CHANGED'),
        );
        expect((await settingsOf(videoId)).document).toEqual({
          ...document,
          halves: HALVES,
          ...(first === 'coach' && { clips: CLIPS }),
        });
      },
    );

    it('takes a document with variables inside it', async () => {
      const videoId = await api.readyVideo();
      const { version, document } = await settingsOf(videoId);
      const saveHalves = (label: string) =>
        api.graphql(
          `mutation ($id: ID!, $basedOn: Int!, $us: JSON!, $them: JSON!, $halves: JSON!, $label: String!) {
            saveSettings(videoId: $id, basedOn: $basedOn, document: {
              game_id: $id, sources: ["part-1.mp4"], us: $us, them: $them, halves: $halves
              clips: [{ id: "first", label: $label, start_s: 1, length_s: 5 }]
            }) { document }
          }`,
          {
            id: videoId,
            basedOn: version,
            us: document.us,
            them: document.them,
            halves: HALVES,
            label,
          },
        );

      // Refused by the scalar, not by the database
      expect(await saveHalves('\u0000')).toMatchObject({
        ...refusedWith('INTERNAL_SERVER_ERROR'),
        message: expect.stringMatching(
          '^Argument "document" has invalid value',
        ),
      });
      expect(await settingsOf(videoId)).toEqual({ version, document });

      expect(await saveHalves('Goal')).toMatchObject({
        saveSettings: { document: { halves: HALVES, clips: CLIPS } },
      });
    });

    it('takes one of two edits of the same version', async () => {
      const videoId = await api.readyVideo();
      const { version, document } = await settingsOf(videoId);
      const other = await hold('videos', videoId);
      const both = [1, 2].map(() => save(videoId, document, version));
      await waitForLocks(api.database, 2);
      await other.commit();

      const answers = await Promise.all(both);
      expect(answers.filter(({ saveSettings }) => saveSettings)).toHaveLength(
        1,
      );
      expect(answers.find(({ error }) => error)).toMatchObject(
        refusedWith('SETTINGS_CHANGED'),
      );
    });

    it('says what is wrong, and changes nothing', async () => {
      const videoId = await api.readyVideo();
      const before = await settingsOf(videoId);

      expect(
        await save(
          videoId,
          { ...before.document, players_on_field: 12, player_names: [] },
          before.version,
        ),
      ).toMatchObject({
        error: {
          code: 'BAD_USER_INPUT',
          problems: [
            'the file: has a key that is not known',
            'players_on_field: must be <= 11',
          ],
        },
      });
      expect(await save(videoId, [], before.version)).toMatchObject(
        refusedWith('BAD_USER_INPUT'),
      );
      expect(await settingsOf(videoId)).toEqual(before);
    });
  });

  it('a video that is deleted meanwhile looks like none', async () => {
    const videoId = await api.readyVideo();
    const { version, document } = await settingsOf(videoId);
    const deletion = await hold('videos', videoId);
    const starting = api.graphql(COACH.startRun, { videoId });
    const saving = save(videoId, document, version);
    await waitForLocks(api.database, 2);
    await deletion.query('DELETE FROM videos WHERE id = $1', [videoId]);
    await deletion.commit();

    expect(await starting).toMatchObject(refusedWith('FORBIDDEN'));
    expect(await saving).toMatchObject(refusedWith('FORBIDDEN'));
  });
});
