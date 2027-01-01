import { ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { Browser, chromium, Page } from '@playwright/test';

import { PANORAMA, startFilmWorker } from './support/film-worker';
import {
  COACH_CLERK_ID,
  freePort,
  seedGame,
  startWholeSystem,
  WholeSystem,
} from './support/whole-system';

// Run by `pnpm nx test-page soccer-stats-gateway`, and not with the other
// tests: it needs Playwright's Chromium and ffmpeg.

const UI = join(__dirname, '../../ui');
const WAIT_MS = 20_000;
/** In the order that the page asks for them, in pixels of the panorama. */
const POINTS = [
  { name: 'c_nl', x: 120, y: 560 },
  { name: 'c_nr', x: 2290, y: 548 },
  { name: 'c_fl', x: 701, y: 93 },
  { name: 'c_fr', x: 1702, y: 88 },
  { name: 'h_n', x: 1203, y: 571 },
  { name: 'h_f', x: 1199, y: 90 },
];

describe('the Film page in a browser', () => {
  let system: WholeSystem;
  let worker: Awaited<ReturnType<typeof startFilmWorker>>;
  let vite: ChildProcess;
  let browser: Browser;
  let page: Page;
  const errors: string[] = [];

  beforeAll(async () => {
    [system, browser] = await Promise.all([
      startWholeSystem(),
      chromium.launch(),
    ]);
    const { gameId } = await seedGame(system);
    worker = await startFilmWorker(system);

    const port = await freePort();
    const url = `http://localhost:${port}/`;
    vite = spawn(
      process.execPath,
      [
        join(__dirname, '../../../../node_modules/vite/bin/vite.js'),
        `--config=${join(UI, 'tests/film-page/vite.config.ts')}`,
        `--port=${port}`,
      ],
      {
        cwd: UI,
        stdio: 'ignore',
        env: {
          PATH: process.env['PATH'],
          STATS_URL: system.statsUrl,
          VIDEO_URL: system.videoUrl,
          GATEWAY_URL: new URL(system.gateway.httpUrl).origin,
        },
      },
    );
    await until('the page is served', () =>
      fetch(url).then(
        ({ ok }) => ok,
        () => false,
      ),
    );

    page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(WAIT_MS);
    page.on('pageerror', (error) => errors.push(String(error)));
    const token = system.authorizationOf(COACH_CLERK_ID).split(' ')[1];
    await page.addInitScript((given) => Object.assign(window, given), {
      underTest: { gameId, token },
    });
    await page.goto(url);
  }, 180_000);

  afterAll(async () => {
    await browser?.close();
    if (vite?.kill()) await once(vite, 'close');
    // Also says what went wrong in the worker
    await worker?.stop().finally(() => system.stop());
  }, 60_000);

  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' });
  const answersTo = (step: string) =>
    worker.answers
      .filter(({ stepId }) => stepId === step)
      .map(({ answer }) => answer);
  const until = async (what: string, is: () => unknown) => {
    for (const end = Date.now() + WAIT_MS; !(await is()); await delay(50)) {
      if (Date.now() > end) throw new Error(`It never came to this: ${what}`);
    }
  };
  const stepsDone = (name: RegExp) =>
    until(`all steps ${name}`, async () => {
      const steps = await page
        .getByRole('button', { name: /^The / })
        .allTextContents();
      return steps.length === 6 && steps.every((text) => name.test(text));
    });

  it('takes a film from upload to result, and changes an answer', async () => {
    // The upload, and the run that begins by itself
    await page.getByLabel("Choose the game's video files").setInputFiles(
      ['first', 'second'].map((text, i) => ({
        name: `${text}.mp4`,
        mimeType: 'video/mp4',
        buffer: Buffer.alloc(100_000 * (i + 1), text),
      })),
    );
    await button(/^Upload/).click();

    /** What is smaller than a finger needs, which is 44 px. */
    const tooSmall = () =>
      page
        .locator('button, select, input:not([type=file])')
        .evaluateAll((controls) =>
          controls
            // The row of a checkbox is pressed, not only its box
            .map(
              (one) =>
                (one.matches('[type=checkbox], [type=radio]') &&
                  one.closest('label')) ||
                one,
            )
            .map((one) => ({ one, box: one.getBoundingClientRect() }))
            .filter(
              ({ box }) => box.width && (box.width < 44 || box.height < 44),
            )
            .map(
              ({ one, box }) => `${one.outerHTML.slice(0, 80)} ${box.height}`,
            ),
        );

    // The field, looked at closely
    await page.getByText('Click this point: near left corner').waitFor();
    const picture = page.getByAltText('The panorama');
    await until('the picture is there', async () => {
      const box = await picture.boundingBox();
      return box && box.width > 0 && (await picture.isVisible());
    });
    for (const { x, y } of POINTS) {
      await button('Whole picture').click();
      // Where the browser shows that pixel, without the page's own reckoning
      const at = async () => {
        const box = await picture.boundingBox();
        if (!box) throw new Error('The picture is gone');
        return {
          x: box.x + (x / PANORAMA.width) * box.width,
          y: box.y + (y / PANORAMA.height) * box.height,
        };
      };
      const first = await at();
      await page.mouse.move(first.x, first.y);
      const before = (await picture.boundingBox())?.width ?? 0;
      await page.mouse.wheel(0, -800);
      await until('closer', async () => {
        return ((await picture.boundingBox())?.width ?? 0) > 1.5 * before;
      });
      const closer = await at();
      await page.mouse.click(closer.x, closer.y);
    }
    await page.getByLabel('Length').fill('70');
    await page.getByLabel('Width', { exact: true }).fill('45');
    expect(await tooSmall()).toEqual([]);
    await button('Done').click();

    // The kits, one of which is two
    const sheetIs = (height: number) =>
      until(`the picture of the groups is ${height} high`, () =>
        page
          .getByAltText('Group 0 on film')
          .evaluate((image: HTMLImageElement) => image.naturalHeight)
          .then((found) => found === height),
      );
    await sheetIs(300);
    const kit = (id: number) => page.getByLabel(`Who is group ${id}?`);
    await kit(0).selectOption('Our players');
    expect(await tooSmall()).toEqual([]);
    await page
      .getByRole('group', { name: /^Group 1 / })
      .getByRole('button', { name: 'These are two kinds of people' })
      .click();
    await kit(2).waitFor();
    await sheetIs(400);
    await kit(2).selectOption('Referee');
    await kit(1).selectOption('Their players');
    await button('Send').click();

    const [{ marks, ...field }] = answersTo('field') as [
      { marks: Record<string, { x: number; y: number }> },
    ];
    expect(field).toEqual({
      length_m: 70,
      width_m: 45,
      snap_lines: ['touchlines', 'goal_lines', 'halfway'],
    });
    expect(Object.keys(marks).sort()).toEqual(
      POINTS.map(({ name }) => name).sort(),
    );
    for (const { name, x, y } of POINTS) {
      expect(Math.abs(marks[name].x - x)).toBeLessThan(2);
      expect(Math.abs(marks[name].y - y)).toBeLessThan(2);
    }

    // Half-time, while another step reports how far it is
    const player = page.locator('video');
    await until('the film is at the guess', () =>
      player.evaluate(
        (video: HTMLVideoElement) =>
          video.readyState >= 2 && video.currentTime === 20,
      ),
    );
    await player.evaluate((video: HTMLVideoElement) => {
      video.addEventListener('loadstart', () => (video.dataset.again = 'yes'));
      video.dataset.mine = 'yes';
      video.currentTime = 31.4;
    });
    const ball = button(/^The ball/);
    const seen = new Set<string | null>();
    await until('three updates', async () => {
      seen.add(await ball.textContent());
      return seen.size > 3;
    });
    expect(
      await player.evaluate((video: HTMLVideoElement) => ({
        ...video.dataset,
        at: video.currentTime,
      })),
    ).toEqual({ mine: 'yes', at: 31.4 });
    await button('Use this moment').click();
    await page.getByLabel('Left, as seen in the picture').check();
    await button('Send').click();
    await until('the answer', () => answersTo('halves').length);
    worker.letBallEnd();

    await stepsDone(/Done/);
    expect(answersTo('groups')).toEqual([
      { split: 1, names: { '0': 'us' } },
      { names: { '0': 'us', '1': 'them', '2': 'official' } },
    ]);
    expect(answersTo('halves')).toEqual([
      { halftime_s: 31, one_half: false, us_defends_first: 'left' },
    ]);

    // All of it is there again
    await page.reload();
    await stepsDone(/Done/);

    // Another half-time, and only what depends on it runs again
    const before = worker.made.length;
    await button(/^The halves/).click();
    await page.getByText('Used: 0:31, left end first').waitFor();
    await button('Change').click();
    await page.getByText(/so do these: The tracks\./).waitFor();
    await page.getByLabel('Half-time').fill('0:40');
    await button('Save and run again').click();
    await stepsDone(/Done|Reused/);
    await until('the last step', () => worker.made.length >= before + 2);
    expect(worker.made.slice(before).map(({ stepId }) => stepId)).toEqual([
      'halves',
      'tracks',
    ]);
    await button(/^The halves/).click();
    await page.getByText('Used: 0:40, left end first').waitFor();

    expect(errors).toEqual([]);
  }, 180_000);
});
