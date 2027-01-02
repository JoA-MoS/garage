import { type ReactNode, useId, useState } from 'react';

/** Games already split and ordered (see groupGames in soccer-stats/utils). */
export interface GameGroups<T> {
  live: readonly T[];
  upcoming: readonly T[];
  past: readonly T[];
}

export interface GameSectionsProps<T> {
  games: GameGroups<T>;
  /** Renders one game. Must set a `key`. */
  renderGame: (game: T) => ReactNode;
  /** Classes for the grid that wraps each section's games. */
  gridClassName: string;
}

/**
 * Lays games out so the one to track is at the top: live games, then
 * upcoming ones (next first), with past games behind a toggle. When there is
 * nothing live or upcoming, past games start expanded.
 */
export const GameSections = <T,>({
  games: { live, upcoming, past },
  renderGame,
  gridClassName,
}: GameSectionsProps<T>) => {
  const pastId = useId();
  // null until the user chooses, so the default can follow the data.
  const [showPastChoice, setShowPastChoice] = useState<boolean | null>(null);
  const showPast =
    showPastChoice ?? (live.length === 0 && upcoming.length === 0);

  return (
    <div className="space-y-6">
      {live.length > 0 && (
        <section aria-label="Live games">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-red-700 dark:text-red-300">
            <span
              className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-500"
              aria-hidden="true"
            />
            Live now
          </h2>
          <div className={gridClassName}>{live.map(renderGame)}</div>
        </section>
      )}

      {upcoming.length > 0 && (
        <section aria-label="Upcoming games">
          <h2 className="mb-3 text-lg font-bold text-gray-900 dark:text-slate-100">
            Upcoming
          </h2>
          <div className={gridClassName}>{upcoming.map(renderGame)}</div>
        </section>
      )}

      {past.length > 0 && (
        <section aria-label="Past games">
          <h2>
            <button
              type="button"
              aria-expanded={showPast}
              aria-controls={pastId}
              onClick={() => setShowPastChoice(!showPast)}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-gray-200 bg-white px-4 py-2 text-left text-lg font-bold text-gray-900 shadow-sm transition hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <span>Past games ({past.length})</span>
              <span className="text-sm font-semibold text-blue-700 dark:text-blue-300">
                {showPast ? 'Hide' : 'Show'}
              </span>
            </button>
          </h2>
          <div id={pastId} hidden={!showPast} className="mt-3">
            {showPast && (
              <div className={gridClassName}>{past.map(renderGame)}</div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
