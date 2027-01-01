import { randomUUID } from 'node:crypto';

import {
  DataSource,
  EntityTarget,
  FindOptionsWhere,
  ObjectLiteral,
} from 'typeorm';

import {
  GameSettings,
  Question,
  Run,
  RunState,
  StepRun,
  Video,
  VideoState,
} from '../src/entities';

import { testDatabase } from './support/database';

describe('the video database', () => {
  let dataSource: DataSource;
  let stop: () => Promise<void>;

  beforeAll(async () => {
    ({ dataSource, stop } = await testDatabase());
  }, 120_000);

  afterAll(() => stop?.());

  const addVideo = () =>
    dataSource.getRepository(Video).save({
      gameId: randomUUID(),
      teamId: randomUUID(),
      ownerId: randomUUID(),
      files: [{ key: 'part-1.mp4', size: 1, uploaded: false }],
      state: VideoState.UPLOADING,
    });

  const addRun = (videoId: string, state: RunState) =>
    dataSource.getRepository(Run).save({ videoId, state, settings: {} });

  it.each([RunState.QUEUED, RunState.RUNNING, RunState.NEEDS_INPUT])(
    'refuses a second unfinished run of a video (%s)',
    async (state) => {
      const video = await addVideo();
      await addRun(video.id, state);

      await expect(addRun(video.id, RunState.QUEUED)).rejects.toThrow(
        'duplicate key',
      );
    },
  );

  it.each([RunState.DONE, RunState.FAILED, RunState.CANCELLED])(
    'allows a new run after one that is %s',
    async (state) => {
      const video = await addVideo();
      await addRun(video.id, state);
      await addRun(video.id, state);

      await expect(addRun(video.id, RunState.QUEUED)).resolves.toBeDefined();
    },
  );

  it('deleting a video deletes its settings, runs, steps and questions', async () => {
    const video = await addVideo();
    await dataSource
      .getRepository(GameSettings)
      .save({ videoId: video.id, document: {}, schemaVersion: 1 });
    const run = await addRun(video.id, RunState.NEEDS_INPUT);
    const step = await dataSource
      .getRepository(StepRun)
      .save({ runId: run.id, stepId: 'field', position: 0 });
    await dataSource.getRepository(Question).save({
      stepRunId: step.id,
      kind: 'field_marks',
      message: 'Mark the field',
      details: {},
      settingsPath: 'field',
    });

    await dataSource.getRepository(Video).delete(video.id);

    const left = async <T extends ObjectLiteral>(
      entity: EntityTarget<T>,
      where: FindOptionsWhere<T>,
    ) => dataSource.getRepository(entity).countBy(where);
    expect(await left(GameSettings, { videoId: video.id })).toBe(0);
    expect(await left(Run, { videoId: video.id })).toBe(0);
    expect(await left(StepRun, { runId: run.id })).toBe(0);
    expect(await left(Question, { stepRunId: step.id })).toBe(0);
  });

  it('leaves what has not happened yet empty, not zero', async () => {
    const video = await addVideo();
    const run = await addRun(video.id, RunState.QUEUED);
    const { id } = await dataSource
      .getRepository(StepRun)
      .save({ runId: run.id, stepId: 'field', position: 0 });

    const step = await dataSource
      .getRepository(StepRun)
      .findOneByOrFail({ id });

    expect(step).toMatchObject({
      tries: 0,
      warnings: [],
      lease: null,
      leaseExpiresAt: null,
      progressDone: null,
      progressTotal: null,
      progressNote: null,
      cacheKey: null,
      outputs: null,
      measurements: null,
      error: null,
      startedAt: null,
      finishedAt: null,
    });
  });

  it('the entities match the migrations', async () => {
    const changes = await dataSource.driver.createSchemaBuilder().log();

    expect(changes.upQueries.map(({ query }) => query)).toEqual([]);
  });
});
