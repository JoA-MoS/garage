import { OVERLAYS } from './analysis/shapes';
import type { Overlay } from './analysis/shapes';

const KEY = 'film.replay.overlays';
const FIRST: Overlay[] = ['numbers'];

/** What was on last time in this browser. */
export function readChoice(): Set<Overlay> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (Array.isArray(kept)) {
      return new Set(OVERLAYS.filter((overlay) => kept.includes(overlay)));
    }
  } catch {
    // Blocked, or not ours
  }
  return new Set(FIRST);
}

export function keepChoice(on: ReadonlySet<Overlay>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...on]));
  } catch {
    // Then it is not remembered
  }
}
