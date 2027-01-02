import { OVERLAYS } from './analysis/shapes';
import type { Overlay } from './analysis/shapes';

const KEY = 'film.replay.overlays';
const SPACE_KEY = 'film.replay.space-in-shirts';
const FIRST: Overlay[] = ['numbers'];

/** What was on last time in this browser. */
export function readChoice(): Set<Overlay> {
  const kept = read(KEY);
  return new Set(
    Array.isArray(kept)
      ? OVERLAYS.filter((overlay) => kept.includes(overlay))
      : FIRST,
  );
}

export const keepChoice = (on: ReadonlySet<Overlay>): void =>
  keep(KEY, [...on]);

/** Whether space has the colours of the shirts, and not two that always differ. */
export const readSpaceInShirts = (): boolean => read(SPACE_KEY) === true;

export const keepSpaceInShirts = (isOn: boolean): void => keep(SPACE_KEY, isOn);

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null; // blocked, or not ours
  }
}

function keep(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Then it is not remembered
  }
}
