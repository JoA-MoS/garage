import type { Point } from './field-view';

export type Marks = Record<string, Point>;

/** How far the coach is with the points of the field. */
export interface Marking {
  marks: Marks;
  /** Those that can't be seen. */
  skipped: string[];
  /** The one that the next click marks. */
  asked: string | null;
  last: string | null;
}

export const begin = (order: string[], marks: Marks): Marking => ({
  marks,
  skipped: [],
  asked: order.find((name) => !marks[name]) ?? null,
  last: null,
});

/** The next that is neither marked nor skipped, also before this one. */
function after(order: string[], name: string, { marks, skipped }: Marking) {
  const at = order.indexOf(name) + 1;
  return (
    [...order.slice(at), ...order.slice(0, at)].find(
      (other) => !marks[other] && !skipped.includes(other),
    ) ?? null
  );
}

export function mark(now: Marking, order: string[], point: Point): Marking {
  const { asked } = now;
  if (!asked) return now;
  const next = {
    ...now,
    marks: { ...now.marks, [asked]: point },
    skipped: now.skipped.filter((name) => name !== asked),
    last: asked,
  };
  return { ...next, asked: after(order, asked, next) };
}

export function skip(now: Marking, order: string[]): Marking {
  const { asked } = now;
  if (!asked) return now;
  const marks = { ...now.marks };
  delete marks[asked];
  const next = { ...now, marks, skipped: [...now.skipped, asked] };
  return { ...next, asked: after(order, asked, next) };
}

/** The one that the arrow keys move: the chosen one, or the last marked. */
export const movable = ({ marks, asked, last }: Marking): string | null =>
  [asked, last].find((name) => name && marks[name]) ?? null;
