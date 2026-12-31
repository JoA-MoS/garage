import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { Client } from 'graphql-ws';

// The video API's own copy of what its page and worker send
/* eslint-disable @nx/enforce-module-boundaries */
import {
  COACH,
  HALVES,
  QUESTION,
  RESULT,
  RUN_UPDATED,
  WORKER,
} from '../../video-api/tests/support/run-operations';
/* eslint-enable @nx/enforce-module-boundaries */

import { startFakeWorker } from './support/fake-worker';
import {
  ask,
  COACH_CLERK_ID,
  follow,
  RIVAL_CLERK_ID,
  seedGame,
  send,
  startWholeSystem,
  WholeSystem,
} from './support/whole-system';

interface Run {
  id: string;
  state: string;
  steps: {
    stepId: string;
    state: string;
    question: { id: string; message: string } | null;
  }[];
}

const GAME_VIDEOS = `query ($id: ID!) {
  game(id: $id) { name videos { id } }
}`;
const GAME_UPDATED = `subscription ($gameId: ID!) {
  gameUpdated(gameId: $gameId) { id durationMinutes }
}`;
const SET_DURATION = `mutation ($id: ID!, $duration: Int!) {
  updateGame(id: $id, updateGameInput: { duration: $duration }) { id }
}`;
const CREATE_VIDEO = `mutation ($gameId: ID!, $teamId: ID!, $files: [NewVideoFile!]!) {
  createVideo(gameId: $gameId, teamId: $teamId, files: $files) {
    video { id }
    uploadUrls
  }
}`;
const TUS = { 'tus-resumable': '1.0.0' };

jest.setTimeout(60_000);

describe('the whole system', () => {
  let system: WholeSystem;
  let game: Awaited<ReturnType<typeof seedGame>>;

  beforeAll(async () => {
    system = await startWholeSystem();
    game = await seedGame(system);
  }, 180_000);
  afterAll(() => system?.stop());

  /** Asks the gateway, as the coach's page does. */
  const coach = <T>(query: string, variables: Record<string, unknown>) =>
    send<T>(
      system.gateway.httpUrl,
      system.authorizationOf(COACH_CLERK_ID),
      query,
      variables,
    );

  /** A new video, made through the gateway and uploaded to the video API. */
  async function uploadVideo() {
    const film = Buffer.from('stands in for film');
    const { createVideo } = await coach<{
      createVideo: { video: { id: string }; uploadUrls: string[] };
    }>(CREATE_VIDEO, {
      gameId: game.gameId,
      teamId: game.teamId,
      files: [{ size: film.length, extension: 'mp4' }],
    });
    const uploadUrl = createVideo.uploadUrls[0];
    const link = system.videoUrl + uploadUrl;
    await fetch(link, {
      method: 'POST',
      headers: { ...TUS, 'upload-length': String(film.length) },
    });
    const { status } = await fetch(link, {
      method: 'PATCH',
      headers: {
        ...TUS,
        'content-type': 'application/offset+octet-stream',
        'upload-offset': '0',
      },
      body: film,
    });
    expect(status).toBe(204);
    return { videoId: createVideo.video.id, uploadUrl };
  }

  /** A queued run of a new video. */
  async function startRun() {
    const video = await uploadVideo();
    const { startRun: run } = await coach<{ startRun: Run }>(COACH.startRun, {
      videoId: video.videoId,
    });
    return { ...video, runId: run.id };
  }

  const cancelRun = (id: string) => coach(COACH.cancelRun, { id });

  /** The first thing a subscription says, be it data or a refusal. */
  async function firstOf(
    client: Client,
    query: string,
    variables: Record<string, unknown>,
  ) {
    try {
      const { value } = await client.iterate({ query, variables }).next();
      return value;
    } catch (errors) {
      return { errors };
    }
  }

  it('upload to finished run', async () => {
    const { videoId } = await uploadVideo();
    const worker = await startFakeWorker(system);
    const { startRun } = await coach<{ startRun: Run }>(COACH.startRun, {
      videoId,
    });
    const updates = follow<{ runUpdated: Run }>(
      system.connect(COACH_CLERK_ID),
      RUN_UPDATED,
      { id: startRun.id },
    );
    const runBecomes = async (state: string) => {
      const { runUpdated } = await updates.until(
        `the run ${state}`,
        (data) => data.runUpdated.state === state,
      );
      return runUpdated;
    };
    await runBecomes('QUEUED');

    const first = await worker.claim();
    expect(first.stepId).toBe('halves');
    await worker.report(WORKER.askQuestion, {
      lease: first.lease,
      question: QUESTION,
    });
    const asked = await runBecomes('NEEDS_INPUT');
    const question = asked.steps.find(
      ({ stepId }) => stepId === 'halves',
    )?.question;
    expect(question).toMatchObject({ message: QUESTION.message });

    await coach(COACH.answerQuestion, { id: question?.id, answer: HALVES });
    const again = await worker.claim();
    expect(again).toMatchObject({
      stepId: 'halves',
      answer: { answer: HALVES },
    });
    await worker.report(WORKER.completeStep, {
      lease: again.lease,
      result: RESULT,
    });
    const last = await worker.claim();
    expect(last.stepId).toBe('tracks');
    await worker.report(WORKER.completeStep, {
      lease: last.lease,
      result: RESULT,
    });

    const done = await runBecomes('DONE');
    expect(done.steps.map(({ stepId, state }) => [stepId, state])).toEqual([
      ['halves', 'DONE'],
      ['tracks', 'DONE'],
    ]);
  });

  it('one connection receives a run update and a stats update', async () => {
    const { runId } = await startRun();
    const client = system.connect(COACH_CLERK_ID);
    let connections = 0;
    client.on('connected', () => connections++);
    const runs = follow<{ runUpdated: Run }>(client, RUN_UPDATED, {
      id: runId,
    });
    const games = follow<{ gameUpdated: { durationMinutes: number } }>(
      client,
      GAME_UPDATED,
      { gameId: game.gameId },
    );
    const run = runs.until('the run', (data) => data.runUpdated.id === runId);
    const changed = games.until(
      'the new duration',
      (data) => data.gameUpdated.durationMinutes === 70,
    );
    // Nothing says when the stats API has begun to listen, so change until heard
    const change = () => coach(SET_DURATION, { id: game.gameId, duration: 70 });
    let changing = change();
    const again = setInterval(() => {
      changing = changing.then(change);
    }, 500);
    try {
      await Promise.all([run, changed]);
    } finally {
      clearInterval(again);
      await changing;
    }
    expect(connections).toBe(1);
    await cancelRun(runId);
  });

  it('Game.videos joins both APIs', async () => {
    // No operation names a game
    await system.statsDatabase.query(
      'UPDATE games SET name = $1 WHERE id = $2',
      ['League opener', game.gameId],
    );
    const { videoId } = await uploadVideo();

    const { game: found } = await coach<{
      game: { name: string; videos: { id: string }[] };
    }>(GAME_VIDEOS, { id: game.gameId });

    expect(found.name).toBe('League opener');
    // The latest first; earlier tests made videos of this game too
    expect(found.videos[0]).toEqual({ id: videoId });
  });

  it("another team's coach sees no film", async () => {
    const { videoId, runId, uploadUrl } = await startRun();
    const worker = await startFakeWorker(system);
    const claim = await worker.claim();
    expect(claim.runId).toBe(runId);
    await worker.report(WORKER.askQuestion, {
      lease: claim.lease,
      question: QUESTION,
    });
    // As the worker would, before it asks
    const picture = join(
      system.filmData,
      videoId,
      'artifacts/halves/question/sheet.jpg',
    );
    await mkdir(dirname(picture), { recursive: true });
    await writeFile(picture, 'stands in for a picture');

    const rightful = system.authorizationOf(COACH_CLERK_ID);
    const rival = system.authorizationOf(RIVAL_CLERK_ID);
    const url = system.gateway.httpUrl;

    // By query
    for (const [query, id] of [
      [COACH.video, videoId],
      [COACH.run, runId],
    ]) {
      expect((await ask(url, rightful, query, { id })).errors).toBeUndefined();
      const refused = await ask(url, rival, query, { id });
      expect(refused.errors?.map((error) => error.extensions?.code)).toEqual([
        'FORBIDDEN',
      ]);
    }

    // By `_entities`, which only the video API itself serves. It refuses with
    // an empty list, for the other coach is staff of a team in this game.
    const entities = async (authorization: string) => {
      const data = await send<{ _entities: [{ videos: { id: string }[] }] }>(
        `${system.videoUrl}/api/graphql`,
        authorization,
        `query ($games: [_Any!]!) {
          _entities(representations: $games) { ... on Game { videos { id } } }
        }`,
        { games: [{ __typename: 'Game', id: game.gameId }] },
      );
      return data._entities[0].videos.map(({ id }) => id);
    };
    expect(await entities(rightful)).toContain(videoId);
    expect(await entities(rival)).toEqual([]);

    // By subscription
    const watch = (clerkId: string) =>
      firstOf(system.connect(clerkId), RUN_UPDATED, { id: runId });
    expect(await watch(COACH_CLERK_ID)).toMatchObject({
      data: { runUpdated: { id: runId } },
    });
    expect(await watch(RIVAL_CLERK_ID)).toMatchObject({
      errors: [{ extensions: { code: 'FORBIDDEN' } }],
    });

    // By a media link: only the rightful coach is given a signed one
    const { run } = await coach<{
      run: { steps: { question: { pictures: string[] } | null }[] };
    }>(COACH.run, { id: runId });
    const signed = run.steps.flatMap(
      (step) => step.question?.pictures ?? [],
    )[0];
    const [unsigned] = signed.split('?');
    const get = async (path: string, authorization = rival) => {
      const response = await fetch(system.videoUrl + path, {
        headers: { authorization },
      });
      return response.status;
    };
    expect(await get(signed, rightful)).toBe(200);
    expect(await get(unsigned)).toBe(403);

    // By the upload address: none is given out, and without its signature it
    // does not answer
    const refused = await ask(url, rival, CREATE_VIDEO, {
      gameId: game.gameId,
      teamId: game.teamId,
      files: [{ size: 1, extension: 'mp4' }],
    });
    expect(refused.errors?.map((error) => error.extensions?.code)).toEqual([
      'FORBIDDEN',
    ]);
    const head = async (path: string, authorization: string) => {
      const response = await fetch(system.videoUrl + path, {
        method: 'HEAD',
        headers: { ...TUS, authorization },
      });
      return response.status;
    };
    expect(await head(uploadUrl, rightful)).toBe(200);
    expect(await head(uploadUrl.split('?')[0], rival)).toBe(403);

    await cancelRun(runId);
  });

  it('the worker dies mid-step', async () => {
    const { runId } = await startRun();
    const updates = follow<{ runUpdated: Run }>(
      system.connect(COACH_CLERK_ID),
      RUN_UPDATED,
      { id: runId },
    );
    const dies = await startFakeWorker(system, 'dies');
    const lost = await dies.claim();
    expect(lost.runId).toBe(runId);
    const second = await startFakeWorker(system, 'second');
    // The step is the first one's as long as its lease lasts
    await expect(second.claim()).rejects.toThrow('There is no step to claim');

    // A minute of silence: the lease is over, and the worker is gone
    await system.videoDatabase.query(
      `UPDATE step_runs SET "leaseExpiresAt" = now() - interval '1 second'
       WHERE lease = $1`,
      [lost.lease],
    );
    await system.videoDatabase.query(
      `UPDATE workers SET "lastSeenAt" = now() - interval '61 seconds'
       WHERE id = $1`,
      [dies.id],
    );
    for (const stepId of ['halves', 'tracks']) {
      const claim = await second.claim();
      expect(claim).toMatchObject({ runId, stepId });
      await second.report(WORKER.completeStep, {
        lease: claim.lease,
        result: RESULT,
      });
    }

    await updates.until(
      'the run DONE',
      (data) => data.runUpdated.state === 'DONE',
    );
    await expect(
      dies.report(WORKER.completeStep, { lease: lost.lease, result: RESULT }),
    ).rejects.toThrow('LEASE_LOST');
  });

  it('try-film takes a file to a finished run', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'try-film-'));
    const film = join(folder, 'game.mp4');
    const answers = join(folder, 'answers.json');
    await writeFile(film, 'stands in for film');
    await writeFile(answers, JSON.stringify({ [QUESTION.kind]: HALVES }));
    const worker = await startFakeWorker(system, 'for-try-film');
    const token = system.authorizationOf(COACH_CLERK_ID).split(' ')[1];
    const script = spawn(
      process.execPath,
      [
        require.resolve('tsx/cli'),
        join(__dirname, '../../video-api/scripts/try-film.ts'),
        game.gameId,
        film,
        `--gateway=${new URL(system.gateway.httpUrl).origin}`,
        `--video-api=${system.videoUrl}`,
        `--answers=${answers}`,
      ],
      { env: { FILM_TOKEN: token } },
    );
    let output = '';
    script.stdout.on('data', (chunk) => (output += chunk));
    script.stderr.on('data', (chunk) => (output += chunk));
    const closed = once(script, 'close');
    try {
      const first = await worker.waitForClaim();
      await worker.report(WORKER.askQuestion, {
        lease: first.lease,
        question: QUESTION,
      });
      for (let step = 0; step < 2; step++) {
        const { lease } = await worker.waitForClaim();
        await worker.report(WORKER.completeStep, { lease, result: RESULT });
      }
      const [exitCode] = await closed;

      expect(output).toContain(': DONE');
      expect(output).not.toContain(token);
      expect(exitCode).toBe(0);
    } catch (error) {
      throw new Error(`try-film printed:\n${output}`, { cause: error });
    } finally {
      script.kill('SIGKILL');
      await rm(folder, { recursive: true });
    }
  });
});
