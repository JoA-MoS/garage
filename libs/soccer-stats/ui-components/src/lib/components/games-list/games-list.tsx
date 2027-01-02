import { useId } from 'react';

import { GameSections, type GameGroups } from './game-sections';

export type GameStatus =
  | 'SCHEDULED'
  | 'FIRST_HALF'
  | 'HALFTIME'
  | 'SECOND_HALF'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export interface GamePresentationData {
  id: string;
  /** Null for games created by hand; the teams are shown instead. */
  name?: string | null;
  /** Null when no start time was set. */
  scheduledStart?: string | null;
  venue?: string;
  status: GameStatus;
  /** The status as shown to the user, e.g. "2nd half". */
  statusLabel: string;
  homeTeam: {
    id: string;
    name: string;
  };
  awayTeam: {
    id: string;
    name: string;
  };
  homeScore?: number;
  awayScore?: number;
  gameFormatName?: string;
}

export interface GamesListProps {
  games: GameGroups<GamePresentationData>;
  loading?: boolean;
  error?: string;
  onGameClick: (gameId: string) => void;
  /** ID of the game pending delete confirmation, or null if none */
  deleteConfirmGameId?: string | null;
  deleteLoading?: boolean;
  deleteError?: string | null;
  onRequestDeleteGame?: (gameId: string) => void;
  onCancelDeleteGame?: () => void;
  onConfirmDeleteGame?: () => void;
}

export const GamesList = ({
  games,
  loading = false,
  error,
  onGameClick,
  deleteConfirmGameId = null,
  deleteLoading = false,
  deleteError,
  onRequestDeleteGame,
  onCancelDeleteGame,
  onConfirmDeleteGame,
}: GamesListProps) => {
  const deleteDialogTitleId = useId();
  const deleteDialogDescriptionId = useId();

  // Helper function to format date for mobile-friendly display
  const formatDate = (value?: string | null) => {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return 'No date set';
    const time = date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${date.toLocaleDateString()} at ${time}`;
  };

  const getGameTitle = (game: GamePresentationData) =>
    game.name || `${game.homeTeam.name} vs ${game.awayTeam.name}`;

  // Helper function to get status badge styling
  const getStatusBadgeClasses = (status: GameStatus) => {
    switch (status) {
      case 'SCHEDULED':
        return 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-800';
      case 'COMPLETED':
        return 'bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-slate-200 border-gray-200 dark:border-slate-700';
      case 'CANCELLED':
        return 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800';
      default: // being played
        return 'bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-200 border-green-200 dark:border-green-800';
    }
  };

  const allGames = [...games.live, ...games.upcoming, ...games.past];
  const deleteConfirmGame = allGames.find(
    (game) => game.id === deleteConfirmGameId,
  );
  const deleteHandlers =
    onRequestDeleteGame && onCancelDeleteGame && onConfirmDeleteGame
      ? {
          onRequestDeleteGame,
          onCancelDeleteGame,
          onConfirmDeleteGame,
        }
      : null;

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="py-8 text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600"></div>
          <p className="text-lg text-gray-600 dark:text-slate-400">
            Loading games...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/40">
        <div className="flex items-center">
          <div className="flex-shrink-0">
            <svg
              className="h-5 w-5 text-red-400"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <div className="ml-3">
            <p className="font-medium text-red-700 dark:text-red-300">
              Error loading games
            </p>
            <p className="mt-1 text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (allGames.length === 0) {
    return (
      <div className="py-12 text-center">
        <svg
          className="mx-auto mb-4 h-12 w-12 text-gray-400 dark:text-slate-500"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
          />
        </svg>
        <h3 className="mb-2 text-lg font-medium text-gray-900 dark:text-slate-100">
          No games found
        </h3>
        <p className="text-gray-600 dark:text-slate-400">
          There are currently no games scheduled.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl dark:text-slate-100">
          All Games
        </h1>
        <div className="text-sm text-gray-600 dark:text-slate-400">
          {allGames.length} {allGames.length === 1 ? 'game' : 'games'}
        </div>
      </div>

      {/* Mobile-first games list */}
      <GameSections
        games={games}
        gridClassName="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 lg:gap-8"
        renderGame={(game) => {
          const title = getGameTitle(game);

          return (
            <div
              key={game.id}
              onClick={() => onGameClick(game.id)}
              className="relative min-h-[120px] cursor-pointer space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition-all duration-200 active:scale-95 active:bg-gray-50 sm:min-h-[140px] sm:space-y-4 sm:p-6 lg:hover:border-blue-300 lg:hover:shadow-md dark:border-slate-700 dark:bg-slate-900 dark:active:bg-slate-800 dark:lg:hover:border-blue-700"
            >
              {deleteHandlers && (
                <button
                  type="button"
                  aria-label={`Delete ${title}`}
                  className="absolute right-3 top-3 rounded-full p-1.5 text-gray-400 transition hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-red-500 dark:text-slate-500 dark:hover:bg-red-900/40 dark:hover:text-red-400"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteHandlers.onRequestDeleteGame(game.id);
                  }}
                >
                  <span aria-hidden="true">🗑️</span>
                </button>
              )}

              {/* Header with status badge */}
              <div className="flex items-start justify-between pr-8">
                <h3 className="text-lg font-semibold leading-tight text-gray-900 sm:text-xl dark:text-slate-100">
                  {title}
                </h3>
                <span
                  className={`shrink-0 rounded-full border px-2 py-1 text-xs font-medium ${getStatusBadgeClasses(game.status)}`}
                >
                  {game.statusLabel}
                </span>
              </div>

              {/* Teams */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-gray-900 dark:text-slate-100">
                    {game.homeTeam.name}
                  </span>
                  {typeof game.homeScore === 'number' && (
                    <span className="text-lg font-bold text-gray-900 dark:text-slate-100">
                      {game.homeScore}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-gray-900 dark:text-slate-100">
                    {game.awayTeam.name}
                  </span>
                  {typeof game.awayScore === 'number' && (
                    <span className="text-lg font-bold text-gray-900 dark:text-slate-100">
                      {game.awayScore}
                    </span>
                  )}
                </div>
              </div>

              {/* Game details */}
              <div className="border-t border-gray-100 pt-2 dark:border-slate-800">
                <div className="flex flex-wrap gap-3 text-xs text-gray-600 dark:text-slate-400">
                  <span className="flex items-center">
                    <svg
                      className="mr-1 h-3 w-3"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path
                        fillRule="evenodd"
                        d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z"
                        clipRule="evenodd"
                      />
                    </svg>
                    {formatDate(game.scheduledStart)}
                  </span>
                  {game.venue && (
                    <span className="flex items-center">
                      <svg
                        className="mr-1 h-3 w-3"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path
                          fillRule="evenodd"
                          d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z"
                          clipRule="evenodd"
                        />
                      </svg>
                      {game.venue}
                    </span>
                  )}
                  {game.gameFormatName && (
                    <span className="flex items-center">
                      <svg
                        className="mr-1 h-3 w-3"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path
                          fillRule="evenodd"
                          d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z"
                          clipRule="evenodd"
                        />
                      </svg>
                      {game.gameFormatName}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        }}
      />

      {deleteHandlers && deleteConfirmGame && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={deleteDialogTitleId}
          aria-describedby={deleteDialogDescriptionId}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md overflow-hidden rounded-lg bg-white shadow-2xl dark:bg-slate-900">
            <div className="px-6 py-5">
              <h3
                id={deleteDialogTitleId}
                className="text-lg font-semibold text-gray-900 dark:text-slate-100"
              >
                Delete this game?
              </h3>
              <p
                id={deleteDialogDescriptionId}
                className="mt-2 text-sm text-gray-600 dark:text-slate-400"
              >
                {getGameTitle(deleteConfirmGame)} won&apos;t be recoverable.
                This can&apos;t be undone.
              </p>
            </div>

            {deleteError && (
              <div className="mx-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                {deleteError}
              </div>
            )}

            <div className="mt-2 flex flex-col-reverse gap-3 border-t border-gray-200 px-6 py-5 sm:flex-row sm:justify-end dark:border-slate-700">
              <button
                onClick={deleteHandlers.onCancelDeleteGame}
                disabled={deleteLoading}
                className="min-h-[44px] rounded-lg border border-gray-300 px-4 py-2 font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={deleteHandlers.onConfirmDeleteGame}
                disabled={deleteLoading}
                className="min-h-[44px] rounded-lg bg-red-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {deleteLoading ? 'Deleting...' : 'Delete game'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
