/** The size of a field, from points clicked on its lines. No map, no React. */

/** In degrees. */
export interface Place {
  lat: number;
  lng: number;
}
export type LineName = 'goal_a' | 'goal_b' | 'near' | 'far';
/** Two places a line. The centre spot can stand in for the far touchline. */
export type Clicks = Partial<Record<LineName, Place[]>> & { spot?: Place };

export interface Measured {
  length_m: number | null;
  width_m: number | null;
  /** To show. None of them means that the size is wrong. */
  problems: string[];
}

/** In metres: east, north. */
type Point = readonly [number, number];
type Line = readonly [Point, Point];

const RADIAN = Math.PI / 180;
/** The WGS84 ellipsoid. */
const A = 6378137;
const E2 = 0.00669437999014;

const MIN_APART_M = 5;
const MAX_ANGLE = 3 * RADIAN;

export function measure({ spot, ...lines }: Clicks): Measured {
  const all = [...Object.values(lines).flat(), spot];
  // A line that was taken back is there, as undefined
  const toMetres = metresAround(all.filter((place) => place !== undefined));
  let isTooShort = false;
  const lineOf = (name: LineName): Line | null => {
    const places = lines[name];
    if (places?.length !== 2) return null;
    const line = [toMetres(places[0]), toMetres(places[1])] as const;
    if (lengthOf(line) >= MIN_APART_M) return line;
    isTooShort = true;
    return null;
  };
  const [goalA, goalB, near, far] = (
    ['goal_a', 'goal_b', 'near', 'far'] as const
  ).map(lineOf);

  const problems: string[] = [];
  if (isTooShort) problems.push('Click two points far apart on each line.');
  if (goalA && goalB && angleBetween(goalA, goalB) > MAX_ANGLE) {
    problems.push('The two goal lines are not parallel. Check their points.');
  }
  if (near && far && angleBetween(near, far) > MAX_ANGLE) {
    problems.push('The two touchlines are not parallel. Check their points.');
  }
  const isSquare = [goalA, goalB].every((goal) =>
    [near, far].every(
      (side) =>
        !goal ||
        !side ||
        Math.abs(angleBetween(goal, side) - Math.PI / 2) <= MAX_ANGLE,
    ),
  );
  // Lines that are not parallel say it better
  if (!isSquare && !problems.some((text) => text.includes('parallel'))) {
    problems.push('The corners are not square. Check the points.');
  }

  return {
    length_m: goalA && goalB && between(goalA, goalB),
    width_m:
      near &&
      (far
        ? between(near, far)
        : spot
          ? 2 * distance(toMetres(spot), near)
          : null),
    problems,
  };
}

/** Flat metres around the middle of these places. Exact enough for a field. */
function metresAround(places: Place[]): (place: Place) => Point {
  const first = places[0] ?? { lat: 0, lng: 0 };
  // From the first, for the date line may lie between them
  const east = (lng: number) => ((lng - first.lng + 540) % 360) - 180;
  const mean = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / (values.length || 1);
  const lat = mean(places.map((place) => place.lat));
  const lng = mean(places.map((place) => east(place.lng)));

  const w = 1 - E2 * Math.sin(lat * RADIAN) ** 2;
  const metresNorth = ((A * (1 - E2)) / w ** 1.5) * RADIAN;
  const metresEast = (A / Math.sqrt(w)) * Math.cos(lat * RADIAN) * RADIAN;
  return (place) => [
    (east(place.lng) - lng) * metresEast,
    (place.lat - lat) * metresNorth,
  ];
}

const lengthOf = ([from, to]: Line): number =>
  Math.hypot(to[0] - from[0], to[1] - from[1]);

/** From a point to a line, extended. */
function distance(point: Point, line: Line): number {
  const [[x, y], [toX, toY]] = line;
  const across = (toX - x) * (point[1] - y) - (toY - y) * (point[0] - x);
  return Math.abs(across) / lengthOf(line);
}

const between = (one: Line, other: Line): number =>
  (distance(one[0], other) +
    distance(one[1], other) +
    distance(other[0], one) +
    distance(other[1], one)) /
  4;

/** From 0 to a right angle, whichever way the lines were clicked. */
function angleBetween(one: Line, other: Line): number {
  const [x1, y1] = [one[1][0] - one[0][0], one[1][1] - one[0][1]];
  const [x2, y2] = [other[1][0] - other[0][0], other[1][1] - other[0][1]];
  return Math.atan2(Math.abs(x1 * y2 - y1 * x2), Math.abs(x1 * x2 + y1 * y2));
}

/** Coordinates as maps give them: "12.3456, 65.4321". */
export function readPlace(text: string): Place | null {
  const number = '([-+]?\\d+(?:\\.\\d+)?)';
  const found = new RegExp(
    `^\\s*\\(?\\s*${number}(?:\\s*,\\s*|\\s+)${number}\\s*\\)?\\s*$`,
  ).exec(text);
  if (!found) return null;
  const [lat, lng] = [Number(found[1]), Number(found[2])];
  return Math.abs(lat) <= 85 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** In metres, by players of one team on the field: length, then width. */
const USUAL: Record<number, [[number, number], [number, number]]> = {
  7: [
    [50, 60],
    [27, 41],
  ],
  9: [
    [64, 73.2],
    [41, 50.3],
  ],
  11: [
    [91, 120],
    [46, 80],
  ],
};
const TO_SPARE_M = 3;

/** A warning if fields for so many players are seldom this big. */
export function unusualSize(
  length_m: number,
  width_m: number,
  players: number,
): string | null {
  const usual = USUAL[players];
  if (!usual) return null;
  const isUsual = [length_m, width_m].every(
    (size, i) =>
      size >= usual[i][0] - TO_SPARE_M - 1e-9 &&
      size <= usual[i][1] + TO_SPARE_M + 1e-9,
  );
  if (isUsual) return null;
  const words = usual.map(([from, to]) => `${from}–${to}`).join(' × ');
  return `Fields for ${players} players a side are usually ${words} m. Check the points.`;
}
