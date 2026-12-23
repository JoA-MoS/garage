/** The fields that say which events belong together and when they happened. */
export interface LinkableEvent {
  id: string;
  parentEventId?: string | null;
  period?: string | null;
  periodSecond: number;
}

const periodOf = (event: { period?: string | null }) => event.period || '1';

/**
 * Pairs each parent event with the event recorded along with it: a goal with
 * its assist, a player going off with the one coming on, the two halves of a
 * position swap (pass the same list twice).
 *
 * Uses the recorded parent link where there is one. Older events without it
 * are matched by time, which needs the period too: the clock restarts each
 * half, so 5:00 happens twice.
 */
export function linkEvents<T extends LinkableEvent>(
  parents: readonly T[],
  candidates: readonly T[],
): Map<string, T> {
  const links = new Map<string, T>();
  const used = new Set<string>();
  const parentIds = new Set(parents.map((parent) => parent.id));

  for (const candidate of candidates) {
    const parentId = candidate.parentEventId;
    if (parentId && parentIds.has(parentId) && !links.has(parentId)) {
      links.set(parentId, candidate);
      used.add(candidate.id);
    }
  }

  for (const parent of parents) {
    if (links.has(parent.id) || used.has(parent.id)) continue;
    const match = candidates.find(
      (candidate) =>
        candidate.id !== parent.id &&
        !candidate.parentEventId &&
        !used.has(candidate.id) &&
        !links.has(candidate.id) &&
        periodOf(candidate) === periodOf(parent) &&
        candidate.periodSecond === parent.periodSecond,
    );
    if (match) {
      links.set(parent.id, match);
      used.add(match.id);
    }
  }

  return links;
}

/**
 * Sorts a match timeline latest first by game time, so a goal added after the
 * fact sits where it happened. Events at the same moment go by when they were
 * recorded.
 */
export function compareMatchEventsLatestFirst(
  a: { period?: string | null; periodSecond: number; createdAt: string },
  b: { period?: string | null; periodSecond: number; createdAt: string },
): number {
  // "1" < "2" < "OT1" < "OT2"
  return (
    periodOf(b).localeCompare(periodOf(a)) ||
    b.periodSecond - a.periodSecond ||
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}
