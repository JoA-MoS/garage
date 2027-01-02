import type { FieldSize, GameInfo, Moment, Place, Side } from '../moment';

export const PICTURE = { width: 1920, height: 1080 };

export const distance = (a: Place, b: Place): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** How far along the way from `from` to `to` a place is, and how far beside it. */
export function alongWay(from: Place, to: Place, place: Place) {
  const length = distance(from, to);
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  const x = place.x - from.x;
  const y = place.y - from.y;
  return { along: x * ux + y * uy, beside: Math.abs(y * ux - x * uy) };
}

export const isWithin = (
  { x, y }: Place,
  { halfLength, halfWidth }: FieldSize,
  margin: number,
): boolean =>
  Math.abs(x) <= halfLength + margin && Math.abs(y) <= halfWidth + margin;

/** In pixels of a picture of 1920×1080. Null behind the camera, or if it isn't known. */
export function toFilm({ toFilm: way }: Moment, { x, y }: Place): Place | null {
  if (!way) return null;
  const depth = way[6] * x + way[7] * y + way[8];
  if (depth <= 0) return null;
  return {
    x: (way[0] * x + way[1] * y + way[2]) / depth,
    y: (way[3] * x + way[4] * y + way[5]) / depth,
  };
}

/**
 * The way back: from the picture to the place on the ground there, or null above
 * the horizon. Made once for a moment, as it is used for each of many pixels.
 */
export function fieldFinder({
  toFilm: way,
}: Moment): ((at: Place) => Place | null) | null {
  if (!way) return null;
  const [a, b, c, d, e, f, g, h, i] = way;
  const size = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (!size) return null;
  return ({ x, y }) => {
    const nearness =
      ((d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d)) / size;
    if (nearness <= 0) return null;
    const along = (e * i - f * h) * x + (c * h - b * i) * y + (b * f - c * e);
    const across = (f * g - d * i) * x + (a * i - c * g) * y + (c * d - a * f);
    return { x: along / size / nearness, y: across / size / nearness };
  };
}

/** Whether the camera shows this place on the ground. */
export function isInPicture(moment: Moment, place: Place): boolean {
  const at = toFilm(moment, place);
  return (
    !!at &&
    at.x >= 0 &&
    at.x <= PICTURE.width &&
    at.y >= 0 &&
    at.y <= PICTURE.height
  );
}

/** The worker gives each of its times for the two minutes that start there. */
const HALF_OF_ENTRY_S = 60;

/** The end that a side attacks at this time, or null if it isn't known. */
export function attackedEnd(
  { attack }: GameInfo,
  side: Side,
  time: number,
): 1 | -1 | null {
  let best: [number, 1 | -1] | null = null;
  const away = ([start]: [number, 1 | -1]) =>
    Math.abs(start + HALF_OF_ENTRY_S - time);
  for (const entry of attack[side]) {
    if (!best || away(entry) < away(best)) best = entry;
  }
  return best && best[1];
}
