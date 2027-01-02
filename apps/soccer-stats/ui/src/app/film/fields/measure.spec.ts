import { describe, expect, it } from 'vitest';

import { measure, readPlace, unusualSize } from './measure';
import type { Clicks, Place } from './measure';

const rad = Math.PI / 180;

/** Vincenty's direct formula: where one gets on the WGS84 ellipsoid. */
function goTo(from: Place, bearing: number, distance: number): Place {
  const a = 6378137;
  const f = 1 / 298.257223563;
  const b = a * (1 - f);
  const u1 = Math.atan((1 - f) * Math.tan(from.lat * rad));
  const sigma1 = Math.atan2(Math.tan(u1), Math.cos(bearing));
  const sinAlpha = Math.cos(u1) * Math.sin(bearing);
  const cos2Alpha = 1 - sinAlpha ** 2;
  const uu = (cos2Alpha * (a * a - b * b)) / (b * b);
  const A = 1 + (uu / 16384) * (4096 + uu * (-768 + uu * (320 - 175 * uu)));
  const B = (uu / 1024) * (256 + uu * (-128 + uu * (74 - 47 * uu)));
  let sigma = distance / (b * A);
  let cos2m = 0;
  for (let i = 0; i < 20; i++) {
    cos2m = Math.cos(2 * sigma1 + sigma);
    const delta =
      B *
      Math.sin(sigma) *
      (cos2m +
        (B / 4) *
          (Math.cos(sigma) * (-1 + 2 * cos2m ** 2) -
            (B / 6) *
              cos2m *
              (-3 + 4 * Math.sin(sigma) ** 2) *
              (-3 + 4 * cos2m ** 2)));
    sigma = distance / (b * A) + delta;
  }
  const [sinS, cosS] = [Math.sin(sigma), Math.cos(sigma)];
  const [sinU, cosU] = [Math.sin(u1), Math.cos(u1)];
  const lat = Math.atan2(
    sinU * cosS + cosU * sinS * Math.cos(bearing),
    (1 - f) *
      Math.hypot(sinAlpha, sinU * sinS - cosU * cosS * Math.cos(bearing)),
  );
  const lambda = Math.atan2(
    sinS * Math.sin(bearing),
    cosU * cosS - sinU * sinS * Math.cos(bearing),
  );
  const C = (f / 16) * cos2Alpha * (4 + f * (4 - 3 * cos2Alpha));
  const L =
    lambda -
    (1 - C) *
      f *
      sinAlpha *
      (sigma + C * sinS * (cos2m + C * cosS * (-1 + 2 * cos2m ** 2)));
  return { lat: lat / rad, lng: ((from.lng + L / rad + 540) % 360) - 180 };
}

const LENGTH = 73;
const WIDTH = 48.2;

/** Clicks on the lines of a field around `centre`, turned by `turn` degrees. */
function clicksOn(
  { lat = 12.3456, lng = 65.4321, turn = 0 } = {},
  bend: Partial<Record<string, [number, number]>> = {},
): Required<Clicks> {
  const at = (x: number, y: number) =>
    goTo({ lat, lng }, turn * rad + Math.atan2(x, y), Math.hypot(x, y));
  const [x, y] = [LENGTH / 2, WIDTH / 2];
  // `bend` moves the second point of a line
  const line = (name: string, from: number[], to: number[]): Place[] => {
    const [dx, dy] = bend[name] ?? [0, 0];
    return [at(from[0], from[1]), at(to[0] + dx, to[1] + dy)];
  };
  return {
    goal_a: line('goal_a', [-x, -20], [-x, 15]),
    goal_b: line('goal_b', [x, 22], [x, -18]),
    near: line('near', [-30, -y], [25, -y]),
    far: line('far', [-20, y], [33, y]),
    spot: at(0, 0),
  };
}
const without = (clicks: Clicks, ...names: (keyof Clicks)[]): Clicks =>
  Object.fromEntries(
    Object.entries(clicks).filter(([name]) => !names.includes(name as never)),
  );

describe('measure', () => {
  for (const lat of [0, 35, -35, 47.5, -47.5, 60]) {
    it.each([0, 30, 90, 135])(
      `is right within 0.1%% at latitude ${lat}, turned by %s°`,
      (turn) => {
        const clicks = clicksOn({ lat, turn });
        for (const given of [without(clicks, 'spot'), without(clicks, 'far')]) {
          const { length_m, width_m, problems } = measure(given);
          expect(Math.abs((length_m ?? 0) / LENGTH - 1)).toBeLessThan(0.001);
          expect(Math.abs((width_m ?? 0) / WIDTH - 1)).toBeLessThan(0.001);
          expect(problems).toEqual([]);
        }
      },
    );
  }

  it('bears a line or spot that was taken back', () => {
    const { width_m } = measure({ ...clicksOn(), far: undefined });
    expect(width_m).toBeCloseTo(WIDTH, 1);
  });

  it('is right across the date line', () => {
    const { length_m } = measure(clicksOn({ lng: 180 }));
    expect(length_m).toBeCloseTo(LENGTH, 1);
  });

  it('gives each size as soon as it can', () => {
    const clicks = clicksOn();
    expect(measure({})).toEqual({
      length_m: null,
      width_m: null,
      problems: [],
    });
    const onlyGoals = measure(without(clicks, 'near', 'far', 'spot'));
    expect(onlyGoals.length_m).toBeCloseTo(LENGTH, 1);
    expect(onlyGoals.width_m).toBeNull();
    const half = { ...clicks, goal_b: clicks.goal_b.slice(0, 1) };
    expect(measure(half).length_m).toBeNull();
    expect(measure(half).width_m).toBeCloseTo(WIDTH, 1);
  });

  it.each([
    [
      'goal_b',
      [4, 0],
      'The two goal lines are not parallel. Check their points.',
    ],
    ['far', [0, 5], 'The two touchlines are not parallel. Check their points.'],
  ] as const)(
    'warns of a bent %s, and still gives a size',
    (name, by, words) => {
      const given = without(clicksOn({}, { [name]: [...by] }), 'spot');
      const { length_m, width_m, problems } = measure(given);
      expect(problems).toContain(words);
      expect(length_m).toBeGreaterThan(60);
      expect(width_m).toBeGreaterThan(40);
    },
  );

  it('warns of corners that are not square', () => {
    const clicks = clicksOn({}, { goal_a: [4, 0], goal_b: [-4.57, 0] });
    const { length_m, problems } = measure(without(clicks, 'spot'));
    expect(problems).toEqual(['The corners are not square. Check the points.']);
    expect(length_m).toBeGreaterThan(60);
  });

  it('warns of nothing for a slip of a metre', () => {
    const clicks = clicksOn({}, { goal_b: [1, 0], far: [0, 1] });
    expect(measure(without(clicks, 'spot')).problems).toEqual([]);
  });

  it('gives no size from two points that are nearly one', () => {
    const clicks = clicksOn({}, { goal_a: [0, -31] }); // 4 m apart
    const { length_m, width_m, problems } = measure(without(clicks, 'spot'));
    expect(length_m).toBeNull();
    expect(width_m).toBeCloseTo(WIDTH, 1);
    expect(problems).toEqual(['Click two points far apart on each line.']);
  });
});

describe('readPlace', () => {
  it.each([
    '12.3456, 65.4321',
    '12.3456,65.4321',
    '  12.3456   65.4321 ',
    '(12.3456, 65.4321)',
  ])('reads %j', (text) => {
    expect(readPlace(text)).toEqual({ lat: 12.3456, lng: 65.4321 });
  });

  it('reads places south and west', () => {
    expect(readPlace('-12.5, -65')).toEqual({ lat: -12.5, lng: -65 });
  });

  it.each([
    '',
    '12.3',
    'the park',
    '85.1, 10',
    '-86, 10',
    '10, 180.5',
    '1, 2, 3',
  ])('refuses %j', (text) => expect(readPlace(text)).toBeNull());
});

describe('unusualSize', () => {
  it.each([
    [55, 35, 7],
    [47, 24, 7], // 3 m to spare
    [63, 44, 7],
    [70, 46, 9],
    [76.2, 53.3, 9],
    [105, 68, 11],
    [30, 20, 8],
  ])('says nothing of %s × %s m for %s', (length, width, players) => {
    expect(unusualSize(length, width, players)).toBeNull();
  });

  it.each([
    [64, 35, 7],
    [55, 45, 7],
    [60, 46, 9],
    [70, 54, 9],
    [80, 50, 11],
    [105, 84, 11],
  ])('speaks of %s × %s m for %s', (length, width, players) => {
    expect(unusualSize(length, width, players)).toContain(
      `${players} players a side`,
    );
  });
});
