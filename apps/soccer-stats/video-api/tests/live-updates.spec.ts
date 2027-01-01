import type { Socket } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import type { PubSub } from 'graphql-subscriptions';
import type { Client } from 'graphql-ws';
import { Client as PgClient } from 'pg';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner';

import { Question, Run } from '../src/entities';
import { QueueService } from '../src/runs/queue.service';
import { RunEvents } from '../src/runs/run-events';
import { RunsService } from '../src/runs/runs.service';

import {
  COACH,
  HALVES,
  manifest,
  QUESTION,
  RESULT,
  RUN_UPDATED,
  step,
  WORKER,
} from './support/run-operations';
import { nextOf, startVideoApi, VideoApi } from './support/video-api';

const CHANNEL = 'graphql_pubsub_events';

jest.setTimeout(30_000);

describe('live updates of a run', () => {
  let api: VideoApi;
  /** Closed after each test. */
  let clients: Client[] = [];
  let others: INestApplication[] = [];

  beforeAll(async () => {
    api = await startVideoApi();
  }, 120_000);
  afterAll(() => api?.stop());
  beforeEach(() => api.database.query('TRUNCATE videos, workers CASCADE'));
  afterEach(async () => {
    jest.restoreAllMocks();
    for (const client of clients) await client.dispose();
    for (const other of others) await other.close();
    clients = [];
    others = [];
    await until(() => listeners() === 0);
  });

  const until = async (isTrue: () => boolean | Promise<boolean>) => {
    while (!(await isTrue())) await delay(10);
  };
  const connect = (authorization?: string) => {
    const client = api.connect(authorization);
    clients.push(client);
    return client;
  };
  const watch = (id: string, client = connect()) =>
    client.iterate({ query: RUN_UPDATED, variables: { id } });
  /** The next update of the run. */
  const next = async (updates: AsyncIterableIterator<unknown>) => {
    const { runUpdated, message } = await nextOf(updates);
    if (!runUpdated) throw new Error(message ?? 'The updates have ended');
    return runUpdated;
  };
  /** The next one for which this is true, for some may come twice. */
  const nextWith = async (
    updates: AsyncIterableIterator<unknown>,
    isRight: (run: {
      state: string;
      steps: { state: string; progress?: { done: number; note: string } }[];
    }) => boolean,
  ) => {
    for (;;) {
      const run = await next(updates);
      if (isRight(run)) return run;
    }
  };
  /** Until every event so far has been sent. */
  const quiet = () => until(() => api.app.get(RunEvents)['recent'].size === 0);
  const listeners = () =>
    Object.keys(api.app.get<PubSub>('PUB_SUB')['subscriptions']).length;

  const start = async (videoId: string) =>
    (await api.graphql(COACH.startRun, { videoId })).startRun;
  const queuedRun = async () => start(await api.readyVideo());
  const cancel = (id: string) => api.graphql(COACH.cancelRun, { id });
  const register = async (...steps: ReturnType<typeof step>[]) =>
    (
      await api.worker(WORKER.registerWorker, {
        name: 'one',
        manifest: manifest(...steps),
        resources: ['cpu'],
      })
    ).registerWorker;
  const claim = async (workerId: string) =>
    (await api.worker(WORKER.claimStep, { workerId, free: ['cpu'] })).claimStep;
  const claimedRun = async (...steps: ReturnType<typeof step>[]) => {
    const { id } = await queuedRun();
    const workerId = await register(...(steps.length ? steps : [step('a')]));
    const { lease } = await claim(workerId);
    return { id, workerId, lease };
  };

  it('begin with the run as it is, and go on with each change', async () => {
    const { id, videoId } = await queuedRun();
    const updates = watch(id);

    expect(await next(updates)).toEqual({
      id,
      videoId,
      state: 'QUEUED',
      createdAt: expect.any(String),
      startedAt: null,
      finishedAt: null,
      waitingForWorker: true,
      steps: [],
    });

    const workerId = await register(step('halves'));
    const { lease } = await claim(workerId);
    const running = await nextWith(updates, ({ state }) => state === 'RUNNING');
    expect(running).toMatchObject({
      waitingForWorker: false,
      steps: [{ stepId: 'halves', state: 'RUNNING' }],
    });

    await api.worker(WORKER.askQuestion, { lease, question: QUESTION });
    const asked = await nextWith(
      updates,
      ({ state }) => state === 'NEEDS_INPUT',
    );
    const [{ question }] = asked.steps;
    await api.graphql(COACH.answerQuestion, {
      id: question.id,
      answer: HALVES,
    });
    const answered = await nextWith(
      updates,
      ({ steps }) => steps[0].state === 'READY',
    );

    const again = await claim(workerId);
    await api.worker(WORKER.completeStep, {
      lease: again.lease,
      result: RESULT,
    });
    const done = await nextWith(updates, ({ state }) => state === 'DONE');

    // As the query gives it: every date, and all that hangs on the run
    const { run } = await api.graphql(COACH.run, { id });
    // The links are signed anew each time
    done.steps[0].question.pictures = run.steps[0].question.pictures;
    expect(done).toEqual(run);
    const dates = [
      running.startedAt,
      answered.steps[0].question.answeredAt,
      done.createdAt,
      done.startedAt,
      done.finishedAt,
    ];
    const stored = await api.database
      .getRepository(Run)
      .findOneByOrFail({ id });
    const { answeredAt } = await api.database
      .getRepository(Question)
      .findOneByOrFail({ id: question.id });
    expect(dates).toEqual(
      [
        stored.startedAt,
        answeredAt,
        stored.createdAt,
        stored.startedAt,
        stored.finishedAt,
      ].map((date) => date?.toISOString()),
    );
  });

  it('a hundred changes in a second send at most two updates, the last one included', async () => {
    const { id, lease } = await claimedRun();
    const updates = watch(id);
    await next(updates);
    const changes = jest.spyOn(RunEvents.prototype, 'changed');
    await quiet();
    const reads = jest.spyOn(RunsService.prototype, 'get');

    const queue = api.app.get(QueueService);
    const begun = Date.now();
    // Together, so that they usually fit into a second
    await Promise.all(
      Array.from({ length: 99 }, () =>
        queue.progress(lease, { done: 1, note: '' }),
      ),
    );
    await queue.progress(lease, { done: 100, note: '' });
    const seconds = Math.floor((Date.now() - begun) / 1_000);
    expect(changes).toHaveBeenCalledTimes(100);
    const last = await nextWith(
      updates,
      ({ steps }) => steps[0].progress?.done === 100,
    );

    expect(last.steps[0].progress).toEqual({
      done: 100,
      total: null,
      note: '',
    });
    await quiet();
    // On a slow machine they take longer, which allows one more for each second
    expect(reads.mock.calls.length).toBeLessThanOrEqual(2 + seconds);
  });

  it('the NOTIFY body holds only the run id', async () => {
    const { id } = await queuedRun();
    const { host, port, username, password, database } = api.database
      .options as unknown as Record<string, string>;
    const listener = new PgClient({
      host,
      port: Number(port),
      user: username,
      password,
      database,
    });
    await listener.connect();
    try {
      const bodies: unknown[] = [];
      listener.on('notification', ({ payload }) =>
        bodies.push(JSON.parse(payload ?? '')),
      );
      await quiet();
      await listener.query(`LISTEN ${CHANNEL}`);

      await cancel(id);
      await until(() => bodies.length > 0);

      // Around the payload, the shared pub/sub puts which event it is
      expect(bodies).toEqual([
        { triggerName: 'runUpdated', payload: { runId: id } },
      ]);
    } finally {
      await listener.end();
    }
  });

  describe('are announced', () => {
    /** Does it, and gives what happened, in order. */
    const recorded = async (work: () => Promise<unknown>) => {
      const happened: string[] = [];
      const commit = PostgresQueryRunner.prototype.commitTransaction;
      const commits = jest
        .spyOn(PostgresQueryRunner.prototype, 'commitTransaction')
        .mockImplementation(async function (this: PostgresQueryRunner) {
          await commit.call(this);
          happened.push('commit');
        });
      const changes = jest
        .spyOn(RunEvents.prototype, 'changed')
        .mockImplementation((id) => void happened.push(id));
      await work();
      commits.mockRestore();
      changes.mockRestore();
      return happened;
    };

    interface Prepared {
      ids: string[];
      work: () => Promise<unknown>;
    }
    const report = async (
      mutation: string,
      variables: object = {},
    ): Promise<Prepared> => {
      const { id, lease } = await claimedRun(step('halves'));
      return {
        ids: [id],
        work: () => api.worker(mutation, { lease, ...variables }),
      };
    };
    /** With one try left for each of two runs, both of silent workers. */
    const expiredRuns = async (tries: number) => {
      const first = await claimedRun();
      const workerId = (
        await api.worker(WORKER.registerWorker, {
          name: 'two',
          manifest: manifest(step('a')),
          resources: ['cpu'],
        })
      ).registerWorker;
      const { id } = await queuedRun();
      await claim(workerId);
      await api.database.query(
        `UPDATE step_runs SET tries = $1, "leaseExpiresAt" = now() - interval '1 second'`,
        [tries],
      );
      return { ids: [first.id, id], workerId };
    };

    /** The id of the run that this begins is known only afterwards. */
    const beginning = (
      mutation: 'startRun' | 'rerunFrom',
      variables: Record<string, unknown>,
    ): Prepared => {
      const ids: string[] = [];
      const work = async () => {
        const answer = await api.graphql(COACH[mutation], variables);
        if (answer[mutation]) ids.push(answer[mutation].id);
        return answer;
      };
      return { ids, work };
    };
    const tryToClaim = (workerId: string) =>
      api.worker(WORKER.claimStep, { workerId, free: ['cpu'] });

    const CHANGES: Record<string, () => Promise<Prepared>> = {
      startRun: async () =>
        beginning('startRun', { videoId: await api.readyVideo() }),
      rerunFrom: async () => {
        const { id, lease } = await claimedRun(step('a'));
        await api.worker(WORKER.completeStep, { lease, result: RESULT });
        return beginning('rerunFrom', { runId: id, stepId: 'a' });
      },
      cancelRun: async () => {
        const { id } = await queuedRun();
        return { ids: [id], work: () => cancel(id) };
      },
      answerQuestion: async () => {
        const { id, lease } = await claimedRun(step('halves'));
        await api.worker(WORKER.askQuestion, { lease, question: QUESTION });
        const { run } = await api.graphql(COACH.run, { id });
        const variables = { id: run.steps[0].question.id, answer: HALVES };
        return {
          ids: [id],
          work: () => api.graphql(COACH.answerQuestion, variables),
        };
      },
      claimStep: async () => {
        const { id } = await queuedRun();
        const workerId = await register(step('a'));
        return { ids: [id], work: () => tryToClaim(workerId) };
      },
      'claimStep that puts steps back': async () => {
        const { ids, workerId } = await expiredRuns(1);
        return { ids, work: () => tryToClaim(workerId) };
      },
      'claimStep that finds nothing to do': async () => {
        const { ids, workerId } = await expiredRuns(3);
        const work = async () => {
          const answer = await tryToClaim(workerId);
          expect(answer.claimStep ?? null).toBeNull();
          return answer;
        };
        return { ids, work };
      },
      reportProgress: () =>
        report(WORKER.reportProgress, { progress: { done: 1 } }),
      askQuestion: () => report(WORKER.askQuestion, { question: QUESTION }),
      completeStep: () => report(WORKER.completeStep, { result: RESULT }),
      failStep: () => report(WORKER.failStep, { error: 'Broken' }),
      releaseStep: () => report(WORKER.releaseStep),
      saveRunSettings: () =>
        report(WORKER.saveRunSettings, { changes: { halves: HALVES } }),
    };

    it.each(Object.entries(CHANGES))(
      'once %s is committed',
      async (_name, prepare) => {
        const { ids, work } = await prepare();

        let answer: unknown;
        const [first, ...changed] = await recorded(async () => {
          answer = await work();
        });

        expect(answer).not.toHaveProperty('message');

        expect(first).toBe('commit');
        expect(changed.sort()).toEqual(ids.sort());
        expect(changed).not.toEqual([]);
      },
    );

    it.each(Object.entries(CHANGES))(
      'never when %s is rolled back',
      async (_name, prepare) => {
        const { work } = await prepare();
        const changed = jest.spyOn(RunEvents.prototype, 'changed');
        const commit = jest
          .spyOn(PostgresQueryRunner.prototype, 'commitTransaction')
          .mockRejectedValueOnce(new Error('rolled back'));

        expect(await work()).toHaveProperty('message', 'rolled back');
        // It got as far as the commit, and tried no other
        expect(commit).toHaveBeenCalledTimes(1);

        expect(changed).not.toHaveBeenCalled();
      },
    );

    it('never by a claim that changes nothing', async () => {
      const workerId = await register(step('a'));

      expect(await recorded(() => claim(workerId))).toEqual(['commit']);
    });

    it('without a change ever failing for it', async () => {
      const { id } = await queuedRun();
      await quiet();
      jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      jest
        .spyOn(api.app.get<PubSub>('PUB_SUB'), 'publish')
        .mockRejectedValue(new Error('no connection'));

      expect((await cancel(id)).cancelRun).toMatchObject({
        state: 'CANCELLED',
      });
      expect((await api.graphql(COACH.run, { id })).run.state).toBe(
        'CANCELLED',
      );
    });
  });

  it('a change between the first reading and the listening is not lost', async () => {
    const { id } = await queuedRun();
    await quiet();
    const runs = api.app.get(RunsService);
    const get = runs.get.bind(runs);
    let reads = 0;
    jest.spyOn(runs, 'get').mockImplementation(async (context, runId) => {
      const run = await get(context, runId);
      // The first one checks access, the second one is sent
      if (++reads === 2) {
        const notified = jest.spyOn(api.app.get<PubSub>('PUB_SUB'), 'publish');
        await cancel(id);
        await until(() => notified.mock.calls.length > 0);
        await notified.mock.results[0].value;
      }
      return run;
    });

    const updates = watch(id);

    expect((await next(updates)).state).toBe('QUEUED');
    expect((await next(updates)).state).toBe('CANCELLED');
  });

  it('come from another process too, also as its last act', async () => {
    const { id, lease } = await claimedRun();
    const updates = watch(id);
    await next(updates);
    const other = await api.startAnother();
    const queue = other.get(QueueService);

    await queue.progress(lease, { done: 1, note: '' });
    await queue.progress(lease, { done: 2, note: 'last' });
    // Before the second in which it may not send is over
    await other.close();

    const last = await nextWith(
      updates,
      ({ steps }) => steps[0].progress?.note === 'last',
    );
    expect(last.state).toBe('RUNNING');
  });

  describe('go on after the connection to Postgres is lost', () => {
    /** Changes the run without an event, as if its event had been missed. */
    const failSilently = (id: string) =>
      api.database.query(`UPDATE runs SET state = 'FAILED' WHERE id = $1`, [
        id,
      ]);
    const LISTENING = `datname = current_database() AND pid <> pg_backend_pid()
      AND (query LIKE 'LISTEN%' OR query LIKE 'NOTIFY%' OR query LIKE 'SELECT pg_backend_pid%')`;
    const cut = async () => {
      const lost = await api.database.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE ${LISTENING}`,
      );
      expect(lost).toHaveLength(1);
    };

    it('for a moment', async () => {
      const { id } = await queuedRun();
      const updates = watch(id);
      expect((await next(updates)).state).toBe('QUEUED');

      await failSilently(id);
      await cut();

      // Without a new event: whoever missed one looks again
      await nextWith(updates, ({ state }) => state === 'FAILED');
    });

    it('for longer than pg-listen tries', async () => {
      const { id } = await queuedRun();
      const updates = watch(id);
      await next(updates);
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const { host, port, username, password, database } = api.database
        .options as unknown as Record<string, string>;
      // From another database, for none can shut itself
      const admin = new PgClient({
        host,
        port: Number(port),
        user: username,
        password,
        database: 'postgres',
      });
      await admin.connect();
      const allow = (isAllowed: boolean) =>
        admin.query(
          `ALTER DATABASE "${database}" ALLOW_CONNECTIONS ${isAllowed}`,
        );
      try {
        await allow(false);
        await cut();
        await until(() => error.mock.calls.length > 0);
        await failSilently(id);
      } finally {
        await allow(true);
        await admin.end();
      }

      await nextWith(updates, ({ state }) => state === 'FAILED');
      // And with events, as before
      await api.database.query(`UPDATE runs SET state = 'QUEUED'`);
      await cancel(id);
      await nextWith(updates, ({ state }) => state === 'CANCELLED');
    });
  });

  describe('of one subscriber', () => {
    it('end without those of another, and leave nothing behind', async () => {
      const { id } = await queuedRun();
      const shared = connect();
      const [first, second, third] = [
        watch(id, shared),
        watch(id, shared),
        watch(id),
      ];
      for (const updates of [first, second, third]) await next(updates);
      const all = listeners();

      // One asks no more, while nothing happens that could wake it
      await first.return?.();
      await until(() => listeners() === (all / 3) * 2);
      // One vanishes, connection and all
      clients[1].terminate();
      await until(() => listeners() === all / 3);

      await cancel(id);
      await nextWith(second, ({ state }) => state === 'CANCELLED');
      await second.return?.();
      await until(() => listeners() === 0);
    });

    describe.each([
      ['access is being checked', 1],
      ['the run is first being read', 2],
    ])('who leaves while %s', (_name, held) => {
      /** Subscribes, and holds that reading of the run until it is released. */
      const begin = async () => {
        const { id } = await queuedRun();
        await quiet();
        const runs = api.app.get(RunsService);
        const get = runs.get.bind(runs);
        let release: () => void = () => undefined;
        const released = new Promise<void>((resolve) => (release = resolve));
        let reads = 0;
        jest.spyOn(runs, 'get').mockImplementation(async (context, runId) => {
          const run = await get(context, runId);
          if (++reads === held) await released;
          return run;
        });
        const watching = jest.spyOn(RunEvents.prototype, 'watch');

        const client = connect();
        const updates = watch(id, client);
        updates.next().catch(() => undefined);
        await until(() => reads === held);
        /** Lets it go on, until it has begun to listen, if only for a moment. */
        const goOn = async () => {
          const { results } = watching.mock;
          const expected = results.length + (held === 1 ? 1 : 0);
          release();
          await until(() => results.length === expected);
          await Promise.all(results.map(({ value }) => value));
        };
        return { id, client, updates, goOn };
      };

      it('is not listened for, if they unsubscribe', async () => {
        const { id, client, updates, goOn } = await begin();

        await updates.return?.();
        // The API reads messages in order, so then it knows
        const other = watch(id, client);
        await next(other);
        await other.return?.();
        await goOn();

        await until(() => listeners() === 0);
      });

      it('is not listened for, if their connection ends', async () => {
        const closed = new Promise((resolve) =>
          api.app
            .getHttpServer()
            .once('upgrade', (_request: unknown, socket: Socket) =>
              socket.once('close', resolve),
            ),
        );
        const { client, goOn } = await begin();

        client.terminate();
        await closed;
        await goOn();

        await until(() => listeners() === 0);
      });
    });

    it('can fail without ending, or touching those of another', async () => {
      const { id } = await claimedRun();
      const { id: otherId } = await queuedRun();
      const client = connect();
      const updates = watch(id, client);
      const others = watch(otherId, client);
      await next(updates);
      await next(others);
      await quiet();

      jest
        .spyOn(api.app.get(RunsService), 'get')
        .mockRejectedValueOnce(new Error('no answer'));
      api.app.get(RunEvents).changed(id);
      let update = await nextOf(updates);
      while (!update.message) update = await nextOf(updates);
      expect(update.message).toBe('no answer');

      await cancel(otherId);
      await nextWith(others, ({ state }) => state === 'CANCELLED');
      await cancel(id);
      await nextWith(updates, ({ state }) => state === 'CANCELLED');
    });

    it('are not those of another run', async () => {
      const [{ id }, { id: otherId }] = [await queuedRun(), await queuedRun()];
      const updates = watch(id);
      await next(updates);
      await quiet();
      const reads = jest.spyOn(api.app.get(RunsService), 'get');

      await cancel(otherId);
      const published = watch(otherId);
      expect((await next(published)).state).toBe('CANCELLED');
      await cancel(id);
      await nextWith(updates, ({ state }) => state === 'CANCELLED');

      // Two for the new subscriber, one for the change it shows
      const read = reads.mock.calls.filter(([, runId]) => runId === id);
      expect(read).toHaveLength(1);
    });
  });

  it('a signed-out person cannot subscribe', async () => {
    const { id } = await queuedRun();

    // The gateway turns this code into UNAUTHENTICATED
    await expect(watch(id, connect('')).next()).rejects.toMatchObject({
      code: 4403,
    });
  });

  it('end after five minutes, so that access is decided again', async () => {
    const { id } = await queuedRun();
    const updates = watch(id);
    await next(updates);

    const now = Date.now();
    const clock = jest.spyOn(Date, 'now');
    clock.mockReturnValue(now + 4.5 * 60_000);
    api.app.get(RunEvents).changed(id);
    expect(await next(updates)).toMatchObject({ id });
    await quiet();

    clock.mockReturnValue(now + 5.5 * 60_000);
    api.app.get(RunEvents).changed(id);
    // The app takes this code as: subscribe again, with a new token
    expect(await nextOf(updates)).toMatchObject({
      error: { code: 'UNAUTHENTICATED' },
    });
    clock.mockRestore();
    expect(await next(watch(id))).toMatchObject({ id });
  });

  it("another team's coach cannot subscribe, nor make it listen", async () => {
    const { id } = await queuedRun();
    const watching = jest.spyOn(RunEvents.prototype, 'watch');

    expect(
      await api.firstUpdate(RUN_UPDATED, { id }, api.rivals),
    ).toMatchObject({ error: { code: 'FORBIDDEN' } });
    expect(watching).not.toHaveBeenCalled();
  });
});
