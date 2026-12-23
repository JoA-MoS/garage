/**
 * Ordering and labels for lists of games, shared by every screen that lists
 * them, so the game being tracked is always at the top.
 */

/** The fields needed to place a game in a list. */
export interface ListableGame {
  status?: string | null;
  scheduledStart?: string | Date | null;
  createdAt?: string | Date | null;
}

export interface GroupedGames<T> {
  /** Being played now, most recent first. */
  live: T[];
  /** Still to be played, next one first. */
  upcoming: T[];
  /** Completed, cancelled or never played, most recent first. */
  past: T[];
}

const LIVE_STATUSES: readonly string[] = [
  'FIRST_HALF',
  'HALFTIME',
  'SECOND_HALF',
  // Legacy: treated as the first half
  'IN_PROGRESS',
];

/**
 * How long past its start time an unstarted game still counts as upcoming.
 * Covers late kickoffs and tracking a game after the fact the same day.
 */
export const UNSTARTED_GAME_GRACE_MS = 12 * 60 * 60 * 1000;

const STATUS_LABELS: Record<string, string> = {
  SCHEDULED: 'Scheduled',
  FIRST_HALF: '1st half',
  HALFTIME: 'Halftime',
  SECOND_HALF: '2nd half',
  IN_PROGRESS: 'Live',
  COMPLETED: 'Final',
  CANCELLED: 'Cancelled',
};

export function isLiveGameStatus(status: string | null | undefined): boolean {
  return !!status && LIVE_STATUSES.includes(status);
}

export function getGameStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replace(/_/g, ' ');
}

function toTime(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/** When the game is (or was): its start time, else when it was created. */
function gameTime(game: ListableGame): number {
  return toTime(game.scheduledStart) ?? toTime(game.createdAt) ?? 0;
}

/**
 * Splits games into live, upcoming and past, each in the order a coach
 * looks for them.
 *
 * Games created by hand have no start time. One created within the grace
 * window is most likely about to be played, so it sorts by its creation
 * time (ahead of future games); older ones go after the dated games rather
 * than being treated as past.
 */
export function groupGames<T extends ListableGame>(
  games: readonly T[],
  now: number = Date.now(),
): GroupedGames<T> {
  const live: T[] = [];
  const upcoming: T[] = [];
  const past: T[] = [];
  const cutoff = now - UNSTARTED_GAME_GRACE_MS;

  for (const game of games) {
    if (isLiveGameStatus(game.status)) {
      live.push(game);
    } else if (game.status === 'COMPLETED' || game.status === 'CANCELLED') {
      past.push(game);
    } else {
      const start = toTime(game.scheduledStart);
      (start === null || start >= cutoff ? upcoming : past).push(game);
    }
  }

  const upcomingTime = (game: T) => {
    const time = gameTime(game);
    return time >= cutoff ? time : Number.MAX_SAFE_INTEGER;
  };
  const newestFirst = (a: T, b: T) => gameTime(b) - gameTime(a);

  live.sort(newestFirst);
  upcoming.sort(
    (a, b) => upcomingTime(a) - upcomingTime(b) || newestFirst(a, b),
  );
  past.sort(newestFirst);

  return { live, upcoming, past };
}
