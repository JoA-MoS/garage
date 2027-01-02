import { execFile } from 'node:child_process';
import { mkdir, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';

// The video API's own copy of what its worker sends
/* eslint-disable @nx/enforce-module-boundaries */
import {
  RESULT,
  step,
  WORKER,
} from '../../../video-api/tests/support/run-operations';
/* eslint-enable @nx/enforce-module-boundaries */

import { Claim, startFakeWorker } from './fake-worker';
import { WholeSystem } from './whole-system';

const run = promisify(execFile);

/** What the worker draws to show a result. */
const DRAWN = 'pictures/1.jpg';

export const PANORAMA = { width: 2400, height: 600 };
const MEANINGS = {
  c_nl: 'near left corner',
  c_nr: 'near right corner',
  c_fl: 'far left corner',
  c_fr: 'far right corner',
  h_n: 'near end of the halfway line',
  h_f: 'far end of the halfway line',
  spot: 'centre spot',
};
/** The settings that each step depends on, besides the steps it needs. */
const STEPS = [
  { ...step('prepare'), settings: [] },
  { ...step('field', ['prepare']), settings: ['field'] },
  { ...step('groups', ['prepare']), settings: ['groups', 'group_splits'] },
  { ...step('ball', ['prepare']), settings: [] },
  { ...step('halves', ['field', 'groups']), settings: ['halves'] },
  { ...step('tracks', ['ball', 'halves']), settings: [] },
  { ...step('replay', ['tracks']), settings: [] },
];

/** As the real worker writes them, for a minute of a made-up game. */
const REPLAY = {
  info: {
    made: 'made-up',
    fps: 30,
    n: 1800,
    window_s: 30,
    windows: 2,
    field: {
      ...{ HX: 35, HY: 25, CIRCLE_R: 7, PEN_W: 30, PEN_D: 12 },
      ...{ GOAL_W: 6, GA_W: 14, GA_D: 4.5 },
    },
    teams: { us: 'Zebras', them: 'Yaks' },
    colors_rgb: {
      us: [200, 200, 255],
      them: [40, 40, 120],
      us_gk: [255, 200, 0],
      them_gk: [0, 200, 200],
      official: [20, 20, 20],
      unknown: [128, 128, 128],
    },
    attack: { us: [[0, 1]], them: [[0, -1]] },
    warnings: [],
  },
  window: (index: number) => ({
    made: 'made-up',
    index,
    frames: Array.from({ length: 900 }, (_, i) => ({
      p: [
        [-10, 0, 0, 10, 1, 0, 0, 1], // has the ball
        [10, 0, 0, 7, 2, 0, 0, 2],
        [0, 12, 1, 0, 3, 0, 0, 3],
        // A metre a second, so the place tells the frame
        [(index * 900 + i) / 30 - 30, -18, 4, 0, 4, 0, 0, 4],
      ],
      b: [-9.5, 0],
      b_src: 'det',
      g: [],
      // From straight above, 20 pixels a metre
      H: [20, 0, 960, 0, -20, 540, 0, 0, 1],
    })),
  }),
};

/**
 * A worker that asks all that the real one can ask, and keeps its results as
 * that does. Its film and its pictures are drawn.
 */
export async function startFilmWorker(system: WholeSystem) {
  const worker = await startFakeWorker(system, 'film', STEPS);
  const answers: { stepId: string; answer: Record<string, unknown> }[] = [];
  const made: { runId: string; stepId: string }[] = [];
  const keys = new Map<string, string>();
  const working = new Set<Promise<void>>();
  let isStopped = false;
  let ballMayEnd = false;
  /** A minute of film. */
  const MEASURED: Record<string, object> = { prepare: { frames: 1800 } };

  const draw = async (claim: Claim, name: string, ...how: string[]) => {
    const file = join(system.filmData, claim.videoId, 'artifacts', name);
    await mkdir(join(file, '..'), { recursive: true });
    await run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', ...how, file]);
    // A browser may keep an old file for long, if nothing tells it not to
    const yesterday = new Date(Date.now() - 86_400_000);
    await utimes(file, yesterday, yesterday);
  };
  const askQuestion = (
    { lease, stepId }: Claim,
    kind: string,
    message: string,
    question: object,
  ) =>
    worker.report(WORKER.askQuestion, {
      lease,
      question: {
        kind,
        message,
        pictures: [],
        details: {},
        proposed: null,
        settingsPath: stepId,
        ...question,
      },
    });
  /** Takes the answer into the settings, as the real worker does. */
  const save = async (claim: Claim, changes: Record<string, unknown>) => {
    await worker.report(WORKER.saveRunSettings, {
      lease: claim.lease,
      changes,
    });
    Object.assign(claim.settings, changes);
  };

  /** Each makes its step, or asks and returns false. */
  const makers: Record<string, (claim: Claim) => Promise<boolean>> = {
    async prepare(claim) {
      await draw(
        claim,
        'prepare/video.mp4',
        ...['-i', 'testsrc=duration=60:size=320x180:rate=5'],
        // What every Chromium can play
        ...['-c:v', 'libvpx-vp9', '-g', '5', '-movflags', '+faststart'],
      );
      return true;
    },
    async field(claim) {
      if (claim.answer) {
        const answer = claim.answer.answer as Record<string, unknown>;
        await save(claim, { field: { ...answer, marks_panorama: 'pano' } });
        return true;
      }
      const { width, height } = PANORAMA;
      await draw(
        claim,
        'field/question/panorama.jpg',
        ...['-i', `testsrc=size=${width}x${height}`, '-frames:v', '1'],
      );
      await askQuestion(claim, 'field_marks', 'Mark the points', {
        pictures: ['panorama.jpg'],
        details: {
          panorama: 'pano',
          marks: Object.keys(MEANINGS),
          meanings: MEANINGS,
          help: 'Near is where the camera stands.',
          missing: Object.keys(MEANINGS),
        },
      });
      return false;
    },
    async groups(claim) {
      const answer = claim.answer?.answer as
        | { names?: Record<string, string | null>; split?: number }
        | undefined;
      const splits = answer?.split === undefined ? [] : [answer.split];
      if (answer && !splits.length) {
        const groups = Object.entries(answer.names ?? {}).map(
          ([id, means]) => ({ id: Number(id), means, active: [] }),
        );
        await save(claim, { groups, groups_proposal: 'groups' });
        return true;
      }
      if (splits.length) await save(claim, { group_splits: splits });
      await draw(
        claim,
        'groups/question/groups.jpg',
        // Higher with each split, at the same address
        ...['-i', `testsrc=size=600x${300 + 100 * splits.length}`],
        ...['-frames:v', '1'],
      );
      const ids = splits.length ? [0, 1, 2] : [0, 1];
      const names = answer?.names ?? {};
      await askQuestion(claim, 'name_groups', 'Who wears these colours?', {
        pictures: ['groups.jpg'],
        proposed: names,
        details: {
          proposal: 'groups',
          chain: ['groups'],
          splits,
          groups: ids.map((id) => ({ id, share: 1 / ids.length, tracks: 9 })),
          missing: ids.filter((id) => !(id in names)),
        },
      });
      return false;
    },
    async ball(claim) {
      const { lease } = claim;
      for (let done = 0; !ballMayEnd && !isStopped; done++) {
        await worker.report(WORKER.reportProgress, {
          lease,
          progress: { done: done % 100, total: 100, note: '' },
        });
        await delay(1000);
      }
      await draw(
        claim,
        `ball/${DRAWN}`,
        ...['-i', 'testsrc=size=640x360', '-frames:v', '1'],
      );
      return true;
    },
    async halves(claim) {
      if (claim.answer) await save(claim, { halves: claim.answer.answer });
      else if (!claim.settings['halves']) {
        await askQuestion(claim, 'halves', 'When was half-time?', {
          proposed: {
            halftime_s: 20,
            one_half: false,
            us_defends_first: null,
          },
        });
        return false;
      }
      return true;
    },
    tracks: async () => true,
    async replay({ videoId }) {
      const folder = join(system.filmData, videoId, 'artifacts', 'replay');
      await mkdir(folder, { recursive: true });
      for (const index of [0, 1]) {
        await writeFile(
          join(folder, `window-000${index}.json.gz`),
          gzipSync(JSON.stringify(REPLAY.window(index))),
        );
      }
      await writeFile(join(folder, 'replay.json'), JSON.stringify(REPLAY.info));
      return true;
    },
  };

  const work = async (claim: Claim) => {
    const { lease, stepId, videoId, runId, settings } = claim;
    if (claim.answer) {
      const answer = claim.answer.answer as Record<string, unknown>;
      answers.push({ stepId, answer });
    }
    const { needs, settings: sections } = STEPS.filter(
      ({ id }) => id === stepId,
    )[0];
    const keyNow = () =>
      JSON.stringify([
        ...sections.map((name) => settings[name] ?? null),
        ...needs.map((need) => keys.get(`${videoId} ${need}`)),
      ]);
    const id = `${videoId} ${stepId}`;
    const reused = !claim.force && !claim.answer && keys.get(id) === keyNow();
    if (!reused) {
      if (!(await makers[stepId](claim))) return;
      made.push({ runId, stepId });
      keys.set(id, keyNow());
    }
    await worker.report(WORKER.completeStep, {
      lease,
      result: {
        ...RESULT,
        reused,
        warnings: [],
        measurements: MEASURED[stepId] ?? {},
        pictures: stepId === 'ball' ? [DRAWN] : [],
      },
    });
  };
  const loop = async () => {
    while (!isStopped) {
      const claim = await worker.claimIfAny();
      if (claim) {
        const one: Promise<void> = work(claim).finally(() =>
          working.delete(one),
        );
        working.add(one);
      } else await delay(100);
    }
    await Promise.all(working);
  };
  /** Rejects as soon as anything goes wrong. */
  const ended = new Promise<void>((resolve, reject) => {
    const add = working.add.bind(working);
    working.add = (one) => {
      one.catch(reject);
      return add(one);
    };
    loop().then(resolve, reject);
  });
  ended.catch(() => undefined); // told by `stop`

  return {
    /** What the coach has answered, in that order. */
    answers,
    /** The steps that were made, and not reused, in that order. */
    made,
    letBallEnd: () => (ballMayEnd = true),
    /** The next time, it goes on until it may end. */
    holdBall: () => (ballMayEnd = false),
    stop: () => {
      isStopped = true;
      return ended;
    },
  };
}
