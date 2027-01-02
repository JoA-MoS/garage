import { OVERLAYS } from './analysis/shapes';
import type { Overlay } from './analysis/shapes';

const KEY = 'film.replay.overlays';
const SPACE_KEY = 'film.replay.space-in-shirts';
const FIRST: Overlay[] = ['numbers'];

/** Where an overlay can be. */
export const PLACES = ['film', 'map'] as const;
export type OverlayPlace = (typeof PLACES)[number];
export type Choice = Record<OverlayPlace, ReadonlySet<Overlay>>;

/** What was on last time in this browser. */
export function readChoice(): Choice {
  const kept = read(KEY);
  // Both had the same once, in a list
  const { film, map } = Array.isArray(kept)
    ? { film: kept, map: kept }
    : ((kept ?? {}) as Record<string, unknown>);
  const overlays = (list: unknown) =>
    new Set(
      Array.isArray(list)
        ? OVERLAYS.filter((overlay) => list.includes(overlay))
        : FIRST,
    );
  return { film: overlays(film), map: overlays(map) };
}

export const keepChoice = ({ film, map }: Choice): void =>
  keep(KEY, { film: [...film], map: [...map] });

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
