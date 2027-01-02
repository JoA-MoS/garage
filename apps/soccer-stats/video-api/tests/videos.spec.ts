import { randomUUID } from 'node:crypto';
import { access, mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { AppModule } from '../src/app/app.module';
import {
  GameSettings,
  Run,
  RunState,
  StepRun,
  Video,
  VideoState,
} from '../src/entities';
import { FilmFiles } from '../src/storage/film-files';

import { findOperations } from './support/operations';
import {
  COACH,
  HALVES,
  manifest,
  QUESTION,
  RUN_UPDATED,
  step,
  WORKER,
} from './support/run-operations';
import { OWNER, someBytes, startVideoApi, VideoApi } from './support/video-api';

const VIDEO = `query ($id: ID!) {
  video(id: $id) { id gameId teamId ownerId state files { size uploaded } }
}`;
const DELETE = `mutation ($id: ID!) { deleteVideo(id: $id) }`;

const VENUES = 'query ($teamId: ID!) { venues(teamId: $teamId) { id } }';
const SAVE_VENUE = `mutation ($teamId: ID!, $venue: VenueInput!, $id: ID) {
  saveVenue(teamId: $teamId, venue: $venue, id: $id) { id }
}`;
const DELETE_VENUE = 'mutation ($id: ID!) { deleteVenue(id: $id) }';
const VENUE = { name: 'A park', lengthM: 70, widthM: 45, snapLines: [] };

describe('videos', () => {
  let api: VideoApi;

  beforeAll(async () => {
    api = await startVideoApi();
  }, 120_000);
  afterAll(() => api?.stop());
  afterEach(() => {
    jest.restoreAllMocks();
    api.game.playersPerTeam = 7;
  });

  const videos = () => api.database.getRepository(Video);
  const exists = (path: string) =>
    access(join(api.filmData, path)).then(
      () => true,
      () => false,
    );

  /** One that is uploaded, with a result of the worker. */
  async function readyVideo(): Promise<string> {
    const bytes = someBytes(10);
    const { video, uploadUrls } = await api.create(bytes);
    await api.upload(uploadUrls[0], bytes);
    const step = join(api.filmData, video.id, 'artifacts/panorama');
    await mkdir(step, { recursive: true });
    await writeFile(join(step, 'panorama.jpg'), 'picture');
    return video.id;
  }

  describe('createVideo', () => {
    it('stores a video with its first settings', async () => {
      const { createVideo } = await api.tryToCreate([
        // More than fits in GraphQL's Int
        { size: 18_000_000_000, extension: 'mov' },
        { size: 5, extension: 'mkv' },
      ]);

      const { video, uploadUrls } = createVideo;
      expect(video).toEqual({
        id: expect.any(String),
        gameId: api.game.id,
        teamId: api.team,
        ownerId: OWNER,
        state: 'UPLOADING',
        files: [
          { size: 18_000_000_000, uploaded: false },
          { size: 5, uploaded: false },
        ],
      });
      expect(uploadUrls).toEqual([
        expect.stringContaining(`/api/film/uploads/${video.id}/part-1.mov?`),
        expect.stringContaining(`/api/film/uploads/${video.id}/part-2.mkv?`),
      ]);
      const settings = await api.database
        .getRepository(GameSettings)
        .findOneByOrFail({ videoId: video.id });
      expect(settings.document).toMatchObject({
        game_id: video.id,
        sources: ['part-1.mov', 'part-2.mkv'],
        players_on_field: 7,
        us: { display_name: 'Lions', numbers: [7, 12] },
        them: { display_name: 'Bears' },
      });
      await videos().delete(video.id);
    });

    it.each([
      ['no files', []],
      ['another kind of file', [{ size: 1, extension: 'avi' }]],
      ['a way out', [{ size: 1, extension: 'mp4/../../x' }]],
      ['an empty file', [{ size: 0, extension: 'mp4' }]],
      ['less than nothing', [{ size: -1, extension: 'mp4' }]],
      ['half a byte', [{ size: 1.5, extension: 'mp4' }]],
      ['too much to count', [{ size: 1e300, extension: 'mp4' }]],
    ])('refuses %s', async (_name, files) => {
      const count = await videos().count();

      expect(await api.tryToCreate(files)).toMatchObject({
        error: { code: 'BAD_USER_INPUT' },
      });
      expect(await videos().count()).toBe(count);
    });

    it('refuses a team that does not play in the game', async () => {
      const other = randomUUID();

      expect(
        await api.tryToCreate([{ size: 1, extension: 'mp4' }], {
          teamId: other,
          coachOf: other,
        }),
      ).toMatchObject({ error: { code: 'BAD_USER_INPUT' } });
    });

    it('says what is wrong with the settings, and keeps nothing', async () => {
      const count = await videos().count();
      // More than the pipeline knows
      api.game.playersPerTeam = 12;

      expect(
        await api.tryToCreate([{ size: 1, extension: 'mp4' }]),
      ).toMatchObject({
        error: {
          code: 'BAD_USER_INPUT',
          problems: ['players_on_field: must be <= 11'],
        },
      });
      expect(await videos().count()).toBe(count);
    });

    describe('when space is short', () => {
      const free = (bytes: number) =>
        jest
          .spyOn(api.app.get(FilmFiles), 'freeBytes')
          .mockResolvedValue(bytes);
      const create = (size: number) =>
        api.tryToCreate([{ size, extension: 'mp4' }]);

      beforeEach(() => api.database.query('DELETE FROM videos'));

      it('refuses when free space is under twice the size', async () => {
        free(1999);
        expect(await create(1000)).toMatchObject({
          error: { code: 'NOT_ENOUGH_SPACE' },
        });

        free(2000);
        expect(await create(1000)).toHaveProperty('createVideo');
      });

      it('leaves room for what other uploads still need', async () => {
        const { uploadUrls } = await api.create(someBytes(1000));
        await api.post(uploadUrls[0], 1000);
        await api.patch(uploadUrls[0], someBytes(400));

        // 600 bytes are still to come, and twice 100
        free(799);
        expect(await create(100)).toMatchObject({
          error: { code: 'NOT_ENOUGH_SPACE' },
        });
        free(800);
        expect(await create(100)).toHaveProperty('createVideo');
      });

      it('does not promise the same space twice', async () => {
        // Slow, so that all three would look before the first one is stored
        free(2000).mockImplementation(async () => {
          await delay(200);
          return 2000;
        });

        const answers = await Promise.all([1, 2, 3].map(() => create(1000)));

        expect(answers.filter(({ createVideo }) => createVideo)).toHaveLength(
          1,
        );
      });
    });
  });

  describe("another team's coach", () => {
    interface Ids {
      videoId: string;
      runId: string;
      questionId: string;
      teamId: string;
      venueId: string;
    }
    // By operation: a new one must be added here
    const OPERATIONS: Record<
      string,
      (ids: Ids, coachOf?: string) => Promise<unknown>
    > = {
      'VideosResolver.createVideo': (_ids, coachOf) =>
        api.tryToCreate([{ size: 1, extension: 'mp4' }], { coachOf }),
      'VideosResolver.video': ({ videoId }, coachOf) =>
        api.graphql(COACH.video, { id: videoId }, coachOf),
      'VideosResolver.deleteVideo': ({ videoId }, coachOf) =>
        api.graphql(DELETE, { id: videoId }, coachOf),
      'VideosResolver.saveSettings': ({ videoId }, coachOf) =>
        api.graphql(
          COACH.saveSettings,
          { videoId, document: {}, basedOn: 1 },
          coachOf,
        ),
      'RunsResolver.run': ({ runId }, coachOf) =>
        api.graphql(COACH.run, { id: runId }, coachOf),
      'RunsResolver.startRun': ({ videoId }, coachOf) =>
        api.graphql(COACH.startRun, { videoId }, coachOf),
      'RunsResolver.cancelRun': ({ runId }, coachOf) =>
        api.graphql(COACH.cancelRun, { id: runId }, coachOf),
      'RunsResolver.rerunFrom': ({ runId }, coachOf) =>
        api.graphql(COACH.rerunFrom, { runId, stepId: 'halves' }, coachOf),
      'RunsResolver.askAgain': ({ runId }, coachOf) =>
        api.graphql(COACH.askAgain, { runId, stepId: 'field' }, coachOf),
      'RunsResolver.answerQuestion': ({ questionId }, coachOf) =>
        api.graphql(
          COACH.answerQuestion,
          { id: questionId, answer: HALVES },
          coachOf,
        ),
      'RunsResolver.runUpdated': ({ runId }, coachOf) =>
        api.firstUpdate(RUN_UPDATED, { id: runId }, coachOf),
      'VenuesResolver.venues': ({ teamId }, coachOf) =>
        api.graphql(VENUES, { teamId }, coachOf),
      'VenuesResolver.saveVenue': ({ venueId }, coachOf) =>
        api.graphql(
          SAVE_VENUE,
          { teamId: coachOf ?? api.team, venue: VENUE, id: venueId },
          coachOf,
        ),
      'VenuesResolver.deleteVenue': ({ venueId }, coachOf) =>
        api.graphql(DELETE_VENUE, { id: venueId }, coachOf),
    };

    /** A video whose run waits for an answer, and a saved field. */
    const askedVideo = async (): Promise<Ids> => {
      const videoId = await readyVideo();
      const { startRun } = await api.graphql(COACH.startRun, { videoId });
      const { registerWorker: workerId } = await api.worker(
        WORKER.registerWorker,
        {
          name: 'one',
          manifest: manifest(step('halves')),
          resources: ['cpu'],
        },
      );
      const { claimStep } = await api.worker(WORKER.claimStep, {
        workerId,
        free: ['cpu'],
      });
      await api.worker(WORKER.askQuestion, {
        lease: claimStep.lease,
        question: QUESTION,
      });
      const { run } = await api.graphql(COACH.run, { id: startRun.id });
      const { saveVenue } = await api.graphql(SAVE_VENUE, {
        teamId: api.team,
        venue: VENUE,
      });
      return {
        videoId,
        runId: run.id,
        questionId: run.steps[0].question.id,
        teamId: api.team,
        venueId: saveVenue.id,
      };
    };
    const everything = () =>
      Promise.all(
        [
          'videos',
          'game_settings',
          'runs',
          'step_runs',
          'questions',
          'venues',
        ].map((table) =>
          api.database.query(`SELECT * FROM ${table} ORDER BY id`),
        ),
      );

    beforeEach(() =>
      api.database.query('TRUNCATE videos, workers, venues CASCADE'),
    );

    it('is refused by every operation', async () => {
      const ids = await askedVideo();
      const before = await everything();
      const { operations, forWorker } = await findOperations(AppModule);

      expect([...Object.keys(OPERATIONS), ...forWorker].sort()).toEqual(
        operations.sort(),
      );
      for (const operation of Object.values(OPERATIONS)) {
        expect(await operation(ids, api.rivals)).toMatchObject({
          error: { code: 'FORBIDDEN' },
        });
      }
      expect(await everything()).toEqual(before);
      expect(await exists(`${ids.videoId}/part-1.mp4`)).toBe(true);
    });

    const BY_ID = Object.entries(OPERATIONS).filter(
      ([name]) => name !== 'VideosResolver.createVideo',
    );

    it.each(BY_ID)(
      'cannot tell from %s what exists',
      async (_name, operation) => {
        const refusal = await operation(await askedVideo(), api.rivals);

        expect(refusal).toMatchObject({ error: { code: 'FORBIDDEN' } });
        for (const id of [randomUUID(), 'not-an-id', '']) {
          const missing = {
            videoId: id,
            runId: id,
            questionId: id,
            teamId: id,
            venueId: id,
          };
          expect(await operation(missing, api.rivals)).toEqual(refusal);
          expect(await operation(missing)).toEqual(refusal);
        }
      },
    );
  });

  it("a person cannot call a worker mutation, nor the worker a person's", async () => {
    const id = randomUUID();
    const forWorker: Record<string, Record<string, unknown>> = {
      registerWorker: { name: 'x', manifest: {}, resources: [] },
      claimStep: { workerId: id, free: [] },
      reportProgress: { lease: id },
      askQuestion: { lease: id, question: QUESTION },
      completeStep: {
        lease: id,
        result: {
          reused: false,
          cacheKey: '',
          outputs: [],
          measurements: {},
          warnings: [],
        },
      },
      failStep: { lease: id, error: '' },
      releaseStep: { lease: id },
      saveRunSettings: { lease: id, changes: {} },
    };
    const forPeople: Record<string, Record<string, unknown>> = {
      video: { id },
      run: { id },
      saveSettings: { videoId: id, document: {}, basedOn: 1 },
      startRun: { videoId: id },
      cancelRun: { id },
      rerunFrom: { runId: id, stepId: 'a' },
      askAgain: { runId: id, stepId: 'field' },
      answerQuestion: { id, answer: {} },
    };
    const refusal = { error: { code: 'UNAUTHENTICATED' } };

    const found = await findOperations(AppModule);
    expect(Object.keys(forWorker).sort()).toEqual(
      found.forWorker.map((name) => name.split('.')[1]).sort(),
    );
    for (const [name, mutation] of Object.entries(WORKER)) {
      expect(await api.graphql(mutation, forWorker[name])).toMatchObject(
        refusal,
      );
    }
    for (const [name, operation] of Object.entries(COACH)) {
      expect(await api.worker(operation, forPeople[name])).toMatchObject(
        refusal,
      );
    }
    expect(await api.worker(DELETE, { id })).toMatchObject(refusal);
  });

  describe('deleteVideo', () => {
    const addRun = (videoId: string, state: RunState) =>
      api.database.getRepository(Run).save({ videoId, state, settings: {} });

    const addStep = (runId: string, leaseEndsIn: number) =>
      api.database.getRepository(StepRun).save({
        runId,
        stepId: 'panorama',
        position: 0,
        lease: randomUUID(),
        leaseExpiresAt: new Date(Date.now() + leaseEndsIn),
      });

    it('removes the files and the rows', async () => {
      const id = await readyVideo();
      const run = await addRun(id, RunState.DONE);
      await addStep(run.id, -1000);

      expect(await api.graphql(DELETE, { id })).toEqual({ deleteVideo: true });

      expect(await exists(id)).toBe(false);
      expect(await videos().findOneBy({ id })).toBeNull();
      expect(
        await api.database.getRepository(GameSettings).findOneBy({
          videoId: id,
        }),
      ).toBeNull();
    });

    it.each([RunState.QUEUED, RunState.RUNNING, RunState.NEEDS_INPUT])(
      'is refused while a run is %s',
      async (state) => {
        const id = await readyVideo();
        await addRun(id, state);

        expect(await api.graphql(DELETE, { id })).toMatchObject({
          error: { code: 'VIDEO_IN_USE' },
        });
        expect(await exists(`${id}/part-1.mp4`)).toBe(true);
        expect(await videos().findOneBy({ id })).not.toBeNull();
      },
    );

    it('is refused while a cancelled step may still be writing', async () => {
      const id = await readyVideo();
      const run = await addRun(id, RunState.CANCELLED);
      const step = await addStep(run.id, 30_000);

      expect(await api.graphql(DELETE, { id })).toMatchObject({
        error: { code: 'VIDEO_IN_USE' },
      });
      expect(await exists(`${id}/part-1.mp4`)).toBe(true);

      await api.database
        .getRepository(StepRun)
        .update(step.id, { leaseExpiresAt: new Date(Date.now() - 1000) });
      expect(await api.graphql(DELETE, { id })).toEqual({ deleteVideo: true });
    });

    it('leaves other videos alone', async () => {
      const [id, other] = [await readyVideo(), await readyVideo()];
      await addRun(other, RunState.RUNNING);

      expect(await api.graphql(DELETE, { id })).toEqual({ deleteVideo: true });

      expect(await exists(`${other}/artifacts/panorama/panorama.jpg`)).toBe(
        true,
      );
    });
  });

  it('links to the joined film once it is prepared', async () => {
    const id = await readyVideo();
    const read = async () =>
      (
        await api.graphql(
          `query ($id: ID!) { video(id: $id) { createdAt film } }`,
          {
            id,
          },
        )
      ).video;
    const { createdAt, film } = await read();
    expect(film).toBeNull();
    expect(Date.now() - Date.parse(createdAt)).toBeLessThan(60_000);

    const folder = join(api.filmData, id, 'artifacts', 'prepare');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'video.mp4'), 'film');

    const link = (await read()).film;
    expect(link).toContain(`/film/media/${id}/prepare/video.mp4?`);
    expect(await (await fetch(api.url + link)).text()).toBe('film');
  });

  it('links to what Replay shows once all of it is there', async () => {
    const id = await readyVideo();
    const read = async () =>
      (
        await api.graphql(
          `query ($id: ID!) { video(id: $id) { replay { info windows } } }`,
          { id },
        )
      ).video.replay;
    expect(await read()).toBeNull();

    const folder = join(api.filmData, id, 'artifacts', 'replay');
    await mkdir(folder, { recursive: true });
    for (let index = 11; index >= 0; index--) {
      const name = `window-${String(index).padStart(4, '0')}.json.gz`;
      await writeFile(join(folder, name), 'window');
    }
    await writeFile(join(folder, 'people.parquet'), 'people');
    await writeFile(join(folder, 'clip-first.json'), 'clip');
    expect(await read()).toBeNull();

    await writeFile(join(folder, 'replay.json'), 'info');
    const { info, windows } = await read();
    expect(await (await fetch(api.url + info)).text()).toBe('info');
    expect(
      windows.map((link: string) => /window-(\d+)/.exec(link)?.[1]),
    ).toEqual(Array.from({ length: 12 }, (_, i) => String(i).padStart(4, '0')));
  });

  it('shows a video to its own team', async () => {
    const id = await readyVideo();

    expect(await api.graphql(VIDEO, { id })).toEqual({
      video: {
        id,
        gameId: api.game.id,
        teamId: api.team,
        ownerId: OWNER,
        state: VideoState.READY,
        files: [{ size: 10, uploaded: true }],
      },
    });
    // Nothing is left over from the upload
    expect(await readdir(join(api.filmData, '_uploads'))).not.toContain(id);
  });
});
