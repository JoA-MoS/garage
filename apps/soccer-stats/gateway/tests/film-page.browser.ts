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

/** Made up, and in the sea. */
const PLACE = { lat: 12.3456, lng: 65.4321 };
/** Of the field there, in metres. */
const FIELD = { length: 70, width: 45 };
/** In the order that the page asks for them: two points on each line. */
const ON_LINES = [
  [-35, -15],
  [-35, 12],
  [35, 14],
  [35, -13],
  [-25, -22.5],
  [20, -22.5],
  [-20, 22.5],
  [28, 22.5],
];
const ESRI =
  'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer';
const GEOCODER =
  'https://geocode-api.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates';
const TILE = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#2f6b34" stroke="#3f8f46"/></svg>`;

/** How far a place so many metres east and north of PLACE is on the map. */
function pixelsTo([east, north]: number[], zoom: number) {
  const angle = (PLACE.lat * Math.PI) / 180;
  const latitude = 111_132.92 - 559.82 * Math.cos(2 * angle); // metres a degree
  const longitude = 111_412.84 * Math.cos(angle) - 93.5 * Math.cos(3 * angle);
  const mercator = (lat: number) =>
    Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
  const world = 256 * 2 ** zoom;
  return {
    x: (east / longitude / 360) * world,
    y: (mercator(PLACE.lat) - mercator(PLACE.lat + north / latitude)) * world,
  };
}

describe('the Film page in a browser', () => {
  let system: WholeSystem;
  let worker: Awaited<ReturnType<typeof startFilmWorker>>;
  let vite: ChildProcess;
  let browser: Browser;
  let page: Page;
  let game: Awaited<ReturnType<typeof seedGame>>;
  let openPage: (gameId: string) => Promise<void>;
  const errors: string[] = [];

  beforeAll(async () => {
    [system, browser] = await Promise.all([
      startWholeSystem(),
      chromium.launch(),
    ]);
    game = await seedGame(system);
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

    openPage = async (gameId) => {
      page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      page.setDefaultTimeout(WAIT_MS);
      page.on('pageerror', (error) => errors.push(String(error)));
      await answerForEsri();
      const token = system.authorizationOf(COACH_CLERK_ID).split(' ')[1];
      await page.addInitScript((given) => Object.assign(window, given), {
        underTest: { gameId, token },
      });
      await page.goto(url);
    };
  }, 180_000);

  afterAll(async () => {
    await browser?.close();
    if (vite?.kill()) await once(vite, 'close');
    // Also says what went wrong in the worker
    await worker?.stop().finally(() => system.stop());
  }, 60_000);

  /** Nothing leaves this computer, and our APIs never hear of a place. */
  const answerForEsri = async () => {
    page.on('request', (request) => {
      if (new URL(request.url()).hostname !== 'localhost') return;
      const sent = `${request.url()} ${request.postData() ?? ''}`;
      if (/12\.345|65\.432/.test(sent)) errors.push(`Told a place: ${sent}`);
    });
    await page.route(
      ({ hostname }) => hostname !== 'localhost',
      (route) => {
        const address = route.request().url();
        if (address.startsWith(`${ESRI}/tile/`)) {
          return route.fulfill({ contentType: 'image/svg+xml', body: TILE });
        }
        if (address === GEOCODER) {
          return route.fulfill({
            json: {
              candidates: [
                {
                  address: '1 Made-up Street',
                  location: { x: PLACE.lng, y: PLACE.lat },
                },
              ],
            },
            headers: { 'access-control-allow-origin': '*' },
          });
        }
        if (address.startsWith(`${ESRI}?f=json`)) {
          return route.fulfill({
            json: { copyrightText: 'The drawn sky' },
            headers: { 'access-control-allow-origin': '*' },
          });
        }
        errors.push(`Asked ${address}`);
        return route.abort();
      },
    );
  };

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
      return steps.length === 7 && steps.every((text) => name.test(text));
    });

  /** The run begins by itself. */
  const upload = async () => {
    await page.getByLabel("Choose the game's video files").setInputFiles(
      ['first', 'second'].map((text, i) => ({
        name: `${text}.mp4`,
        mimeType: 'video/mp4',
        buffer: Buffer.alloc(100_000 * (i + 1), text),
      })),
    );
    await button(/^Upload/).click();
  };

  /** Marks the field, looked at closely. */
  const markPoints = async () => {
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
  };

  /** Clicks the lines of FIELD on the satellite photo. */
  const measureField = async () => {
    await button('Measure a new field').click();
    await page.getByLabel('Address of the field').fill('1 Made-up Street');
    await button('Go').click();
    const map = page.getByRole('application', { name: /^Satellite photo/ });
    await map.getByText('The drawn sky').waitFor();
    await map.getByText('Powered by Esri').waitFor();
    expect(await tooSmall()).toEqual([]);
    // The middle of the photo, which is where the address is
    await page.getByText('click the middle of your field').waitFor();
    await map.click();
    await page.getByText('Click two points on one goal line').waitFor();
    for (let closer = 0; closer < 2; closer++) {
      await map.getByRole('button', { name: 'Zoom in' }).click();
      await delay(600); // it glides there
    }
    await map.scrollIntoViewIfNeeded();
    const box = await map.boundingBox();
    if (!box) throw new Error('There is no map');
    for (const place of ON_LINES) {
      const { x, y } = pixelsTo(place, 20);
      await page.mouse.click(
        box.x + box.width / 2 + x,
        box.y + box.height / 2 + y,
      );
    }
    await page.getByText('All lines are done').waitFor();
    await button('Use this size').click();
  };

  /** What is smaller than a finger needs, which is 44 px. */
  const tooSmall = () =>
    page
      .locator('button, [role=button], select, input:not([type=file])')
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
          .filter(({ box }) => box.width && (box.width < 44 || box.height < 44))
          .map(({ one, box }) => `${one.outerHTML.slice(0, 80)} ${box.height}`),
      );

  it('takes a film from upload to result, and changes an answer', async () => {
    await openPage(game.gameId);
    await upload();

    await measureField();
    const length = Number(await page.getByLabel('Length').inputValue());
    expect(Math.abs(length / FIELD.length - 1)).toBeLessThan(0.01);
    await button('Save this field for next time').click();
    await page.getByLabel('Name of the field').fill('Made-up Park');
    await button('Save').click();
    await page.getByText('Made-up Park', { exact: true }).waitFor();
    await markPoints();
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

    const [{ marks, length_m, width_m, ...field }] = answersTo('field') as [
      {
        marks: Record<string, { x: number; y: number }>;
        length_m: number;
        width_m: number;
      },
    ];
    expect(field).toEqual({
      snap_lines: ['touchlines', 'goal_lines', 'halfway'],
    });
    expect(Math.abs(length_m / FIELD.length - 1)).toBeLessThan(0.01);
    expect(Math.abs(width_m / FIELD.width - 1)).toBeLessThan(0.01);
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

    // What the worker drew of a result
    await button(/^The ball/).click();
    const drawn = page.getByAltText('The ball, picture 1');
    await until('the drawn picture', () =>
      drawn.evaluate((image: HTMLImageElement) => image.naturalWidth === 640),
    );
    expect(await button('Make the missing pictures').count()).toBe(0);

    // Another half-time, and only what depends on it runs again
    const before = worker.made.length;
    await button(/^The halves/).click();
    await page.getByText('Used: 0:31, left end first').waitFor();
    await button('Change').click();
    await page.getByText(/so do these: The tracks/).waitFor();
    await page.getByLabel('Half-time').fill('0:40');
    await button('Save and run again').click();
    await stepsDone(/Done|Reused/);
    await until('the last step', () => worker.made.length >= before + 3);
    expect(worker.made.slice(before).map(({ stepId }) => stepId)).toEqual([
      'halves',
      'tracks',
      'replay',
    ]);
    await button(/^The halves/).click();
    await page.getByText('Used: 0:40, left end first').waitFor();

    expect(errors).toEqual([]);
  }, 180_000);

  it('opens Replay, shows lanes and tries What if', async () => {
    await page.getByRole('link', { name: 'Open Replay' }).click();
    const player = page.locator('video');
    const film = page.getByTestId('film-overlay');
    const map = page.getByRole('group', { name: 'Map of the field' });
    /** Where a piece of What if stands, in metres to the right. */
    const placeOf = async (name: string) => {
      const style = await map
        .getByRole('button', { name })
        .getAttribute('style');
      return (
        (Number(/left: ([\d.]+)%/.exec(style ?? '')?.[1]) / 100 - 0.5) * 78
      );
    };
    /** Of the film's canvas, in the middle of the lane from 10 to 7. */
    const laneColour = () =>
      film.evaluate((canvas: HTMLCanvasElement) => {
        const { width, height } = canvas;
        const at = canvas
          .getContext('2d')
          ?.getImageData(width / 2, height / 2, 1, 1).data;
        if (!at || !at[3]) return 'none';
        return at[0] > at[1] ? 'red' : 'green';
      });
    await until('the tracking is there', async () =>
      button('What if').isEnabled(),
    );
    expect(await tooSmall()).toEqual([]);

    await page.keyboard.press('Space');
    await until('it plays', () =>
      player.evaluate((video: HTMLVideoElement) => video.currentTime > 1),
    );
    await page.keyboard.press('Space');
    await button('Pause').waitFor({ state: 'hidden' });
    const time = await player.evaluate(
      (video: HTMLVideoElement) => video.currentTime,
    );
    expect(await laneColour()).toBe('none');
    await page
      .getByRole('checkbox', { name: 'Passing lanes on the video' })
      .check();
    await until('the lane', async () => (await laneColour()) === 'green');

    await button('What if').click();
    // The film has a picture for every 6 frames of the tracking
    const frame = ((await placeOf('Official')) + 30) * 30;
    expect(Math.abs(frame - time * 30)).toBeLessThanOrEqual(7);

    const box = await map.boundingBox();
    if (!box) throw new Error('There is no map');
    const at = (x: number, y: number) =>
      [
        box.x + ((x + 39) / 78) * box.width,
        box.y + ((29 - y) / 58) * box.height,
      ] as const;
    await page.mouse.move(...at(0, 12));
    await page.mouse.down();
    await page.mouse.move(...at(2, 5), { steps: 4 });
    await page.mouse.move(...at(4, 0.5), { steps: 4 });
    await page.mouse.up();
    expect(await laneColour()).toBe('red');
    expect(await placeOf('Opponent, number not known')).toBeCloseTo(4, 0);
    await button('Put back').click();
    expect(await laneColour()).toBe('green');

    await page.setViewportSize({ width: 375, height: 812 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
    const [filmBox, mapBox] = [
      await player.boundingBox(),
      await map.boundingBox(),
    ];
    expect(mapBox?.y).toBeGreaterThan((filmBox?.y ?? 0) + 100);
    expect(await tooSmall()).toEqual([]);

    // On its side, the film is as high as the screen
    await page.setViewportSize({ width: 844, height: 390 });
    await button('What if').click();
    await button('Big video').click();
    await until('the film is large', async () => {
      const height = (await player.boundingBox())?.height ?? 0;
      return height > 350 && height <= 390;
    });

    expect(errors).toEqual([]);
  }, 60_000);

  it('knows the field and the usual times in the next game', async () => {
    await page.close();
    worker.holdBall();
    await openPage(await game.addAnother());
    await upload();

    await until('the time left', async () =>
      / left/.test((await button(/^The ball/).textContent()) ?? ''),
    );
    await page.getByText('Which field was this game on?').waitFor();
    expect(await tooSmall()).toEqual([]);
    await page
      .getByRole('listitem', { name: 'Made-up Park' })
      .getByRole('button', { name: 'Use this field' })
      .click();
    await markPoints();
    await button('Done').click();

    await until('the answer', () => answersTo('field').length === 2);
    const [first, second] = answersTo('field');
    expect({ ...second, marks: null }).toEqual({ ...first, marks: null });
    worker.letBallEnd();
    expect(errors).toEqual([]);
  }, 120_000);
});
