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
  COACH_CLERK_ID,
  follow,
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
  async function uploadVideo(): Promise<string> {
    const film = Buffer.from('stands in for film');
    const { createVideo } = await coach<{
      createVideo: { video: { id: string }; uploadUrls: string[] };
    }>(
      `mutation ($gameId: ID!, $teamId: ID!, $files: [NewVideoFile!]!) {
        createVideo(gameId: $gameId, teamId: $teamId, files: $files) {
          video { id }
          uploadUrls
        }
      }`,
      {
        gameId: game.gameId,
        teamId: game.teamId,
        files: [{ size: film.length, extension: 'mp4' }],
      },
    );
    const link = system.videoUrl + createVideo.uploadUrls[0];
    const tus = { 'tus-resumable': '1.0.0' };
    await fetch(link, {
      method: 'POST',
      headers: { ...tus, 'upload-length': String(film.length) },
    });
    const { status } = await fetch(link, {
      method: 'PATCH',
      headers: {
        ...tus,
        'content-type': 'application/offset+octet-stream',
        'upload-offset': '0',
      },
      body: film,
    });
    expect(status).toBe(204);
    return createVideo.video.id;
  }

  it('upload to finished run', async () => {
    const videoId = await uploadVideo();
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
});
