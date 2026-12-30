import { randomUUID } from 'node:crypto';

import { StepRun, Worker } from '../src/entities';

import {
  COACH,
  HALVES,
  manifest,
  QUESTION,
  RESULT,
  step,
  WORKER,
} from './support/run-operations';
import { startVideoApi, VideoApi } from './support/video-api';

const refusedWith = (code: string, ...problems: string[]) => ({
  error: { code, ...(problems.length && { problems }) },
});

describe("the worker's mutations", () => {
  let api: VideoApi;

  beforeAll(async () => {
    api = await startVideoApi();
  }, 120_000);
  afterAll(() => api?.stop());
  beforeEach(() => api.database.query('TRUNCATE videos, workers CASCADE'));

  const register = (list: unknown = manifest(step('halves'))) =>
    api.worker(WORKER.registerWorker, {
      name: 'one',
      manifest: list,
      resources: ['cpu'],
    });
  const claim = (workerId: string) =>
    api.worker(WORKER.claimStep, { workerId, free: ['cpu'] });

  const claimed = async () => {
    const videoId = await api.readyVideo();
    await api.graphql(COACH.startRun, { videoId });
    const { registerWorker } = await register();
    const { claimStep } = await claim(registerWorker);
    return claimStep;
  };

  it('take a step from the queue to its end', async () => {
    const videoId = await api.readyVideo();
    const { startRun } = await api.graphql(COACH.startRun, { videoId });
    const { registerWorker: workerId } = await register();

    const { claimStep } = await claim(workerId);
    expect(claimStep).toEqual({
      lease: expect.any(String),
      runId: startRun.id,
      videoId,
      stepId: 'halves',
      version: 3,
      force: false,
      settings: expect.objectContaining({
        game_id: videoId,
        sources: ['part-1.mp4'],
      }),
      answer: null,
    });
    expect(await claim(workerId)).toEqual({ claimStep: null });

    const { lease } = claimStep;
    expect(await api.worker(WORKER.releaseStep, { lease })).toEqual({
      releaseStep: true,
    });
    const again = (await claim(workerId)).claimStep;
    expect(
      await api.worker(WORKER.completeStep, {
        lease: again.lease,
        result: RESULT,
      }),
    ).toEqual({ completeStep: true });
    expect(
      await api.database
        .getRepository(StepRun)
        .findOneByOrFail({ runId: startRun.id }),
    ).toMatchObject({
      state: 'DONE',
      cacheKey: 'key',
      outputs: RESULT.outputs,
      measurements: RESULT.measurements,
    });
  });

  it('say that a lease is lost', async () => {
    const reports = {
      [WORKER.reportProgress]: {},
      [WORKER.askQuestion]: { question: QUESTION },
      [WORKER.completeStep]: { result: RESULT },
      [WORKER.failStep]: { error: 'Broken' },
      [WORKER.releaseStep]: {},
      [WORKER.saveRunSettings]: { changes: { halves: HALVES } },
    };
    for (const [report, variables] of Object.entries(reports)) {
      for (const lease of [randomUUID(), 'not-an-id']) {
        expect(await api.worker(report, { lease, ...variables })).toMatchObject(
          refusedWith('LEASE_LOST'),
        );
      }
    }
  });

  it('say that a worker is unknown', async () => {
    for (const workerId of [randomUUID(), 'not-an-id']) {
      expect(await claim(workerId)).toMatchObject(
        refusedWith('UNKNOWN_WORKER'),
      );
    }
  });

  describe('registerWorker', () => {
    it.each<[string, unknown, string]>([
      ['no object', 'steps', 'the manifest: must be object'],
      ['no steps', manifest(), 'steps: must NOT have fewer than 1 items'],
      [
        'another version',
        { ...manifest(step('a')), schema_version: 2 },
        'schema_version: must be equal to constant',
      ],
      [
        'a step without a label',
        manifest({ ...step('a'), label: undefined as unknown as string }),
        "steps.0: must have required property 'label'",
      ],
      [
        'a step id that is a path',
        manifest(step('../a')),
        'steps.0.id: must match pattern "^[a-z][a-z0-9_]*$"',
      ],
      [
        'an unknown resource',
        manifest(step('a', [], 'tpu')),
        'steps.0.resource: must be equal to one of the allowed values',
      ],
      [
        'a step twice',
        manifest(step('a'), step('a')),
        'steps.1.id: is used twice',
      ],
      // Neither would ever be ready, and their run would never end
      [
        'an unknown need',
        manifest(step('a', ['b'])),
        'steps.0.needs: must name earlier steps only',
      ],
      [
        'a circle',
        manifest(step('a', ['b']), step('b', ['a'])),
        'steps.0.needs: must name earlier steps only',
      ],
    ])('refuses a list with %s', async (_name, list, problem) => {
      expect(await register(list)).toMatchObject(
        refusedWith('BAD_USER_INPUT', problem),
      );
      expect(await api.database.getRepository(Worker).count()).toBe(0);
    });
  });

  it.each<[string, object, string]>([
    ['details', { details: [1] }, 'details: must be an object'],
    [
      'a picture elsewhere',
      { pictures: ['../../other/part-1.mp4'] },
      'pictures: must be file names',
    ],
    [
      "the worker's notes",
      { pictures: ['question.json'] },
      'pictures: must be file names',
    ],
    [
      'an unknown section',
      { settingsPath: 'halves.halftime_s' },
      'settingsPath: must be a section of the settings that can change',
    ],
    [
      'a fixed section',
      { settingsPath: 'game_id' },
      'settingsPath: must be a section of the settings that can change',
    ],
  ])('askQuestion refuses %s', async (_name, changes, problem) => {
    const { lease } = await claimed();

    expect(
      await api.worker(WORKER.askQuestion, {
        lease,
        question: { ...QUESTION, ...changes },
      }),
    ).toMatchObject(refusedWith('BAD_USER_INPUT', problem));
    expect(await api.worker(WORKER.reportProgress, { lease })).toEqual({
      reportProgress: { cancel: false },
    });
  });

  it.each([[[1]], [{ tracks: 'two' }]])(
    'completeStep refuses the measurements %j',
    async (measurements) => {
      const { lease } = await claimed();

      expect(
        await api.worker(WORKER.completeStep, {
          lease,
          result: { ...RESULT, measurements },
        }),
      ).toMatchObject(
        refusedWith(
          'BAD_USER_INPUT',
          'measurements: must be an object of numbers',
        ),
      );
    },
  );

  it.each<[unknown, string]>([
    [3, 'changes: must be an object'],
    [[], 'changes: must be an object'],
    [{ halves: { halftime_s: 'soon' } }, 'halves.halftime_s: must be number'],
    [{ sources: ['part-2.mp4'] }, 'sources: cannot be changed'],
  ])('saveRunSettings refuses %j', async (changes, problem) => {
    const { lease } = await claimed();

    expect(
      await api.worker(WORKER.saveRunSettings, { lease, changes }),
    ).toMatchObject(refusedWith('BAD_USER_INPUT', problem));
  });
});
