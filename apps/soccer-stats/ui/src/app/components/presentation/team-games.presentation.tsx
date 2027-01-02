import { useId } from 'react';

import { GameSections } from '@garage/soccer-stats/ui-components';
import {
  getGameStatusLabel,
  groupGames,
  isLiveGameStatus,
} from '@garage/soccer-stats/utils';

import { findGameTeam } from '../../utils/game-team-display';

// =============================================================================
// TYPES - Pure presentation types (no GraphQL dependencies)
// =============================================================================

interface GameFormData {
  opponentTeamId: string;
  gameFormatId: string;
  duration: number;
  isHome: boolean;
}

interface EditGameFormData {
  gameFormatId: string;
  duration: number;
}

interface GameTeamInfo {
  id: string;
  teamType: string;
  finalScore?: number | null;
  team: {
    id: string;
    name: string;
    shortName?: string | null;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
  };
}

interface GameFormatInfo {
  id: string;
  name: string;
  playersPerTeam: number;
  durationMinutes: number;
}

interface GameInfo {
  id: string;
  name?: string | null;
  status: string;
  scheduledStart?: string | null;
  venue?: string | null;
  createdAt: string;
  format: GameFormatInfo;
  teams: readonly GameTeamInfo[];
  /** Which side the current team is on */
  currentTeamType: string;
  currentTeamScore?: number | null;
}

interface OpponentInfo {
  id: string;
  name: string;
  shortName?: string | null;
}

interface TeamGamesPresentationProps {
  teamId: string;
  games: GameInfo[];
  availableOpponents: OpponentInfo[];
  gameFormats: GameFormatInfo[];
  showCreateForm: boolean;
  gameForm: GameFormData;
  loading: boolean;
  createLoading: boolean;
  /** Error message to display in the form (validation, mutation, or data loading errors) */
  error?: string | null;
  /** ID of the game pending delete confirmation, or null if none */
  deleteConfirmGameId: string | null;
  deleteLoading: boolean;
  deleteError?: string | null;
  /** ID of the game whose format is being edited, or null if the edit modal is closed */
  editGameId: string | null;
  editForm: EditGameFormData;
  editLoading: boolean;
  editError?: string | null;
  onCreateGame: () => void;
  onCancelCreate: () => void;
  onFormChange: (field: string, value: string | number | boolean) => void;
  onSubmitGame: () => void;
  onViewGame: (gameId: string) => void;
  onRequestDeleteGame: (gameId: string) => void;
  onCancelDeleteGame: () => void;
  onConfirmDeleteGame: () => void;
  onRequestEditGame: (gameId: string) => void;
  onCancelEditGame: () => void;
  onEditFormChange: (
    field: keyof EditGameFormData,
    value: string | number,
  ) => void;
  onSubmitEditGame: () => void;
}

/** Games can only have their format edited before they've started. */
const EDITABLE_GAME_STATUS = 'SCHEDULED';

function formatGameDate(value?: string | null) {
  if (!value) return 'Date not scheduled';
  const date = new Date(value);
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    // Past seasons are listed too, so say which year when it isn't this one.
    year:
      date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const TeamGamesPresentation = ({
  teamId,
  games,
  availableOpponents,
  gameFormats,
  showCreateForm,
  gameForm,
  loading,
  createLoading,
  error,
  deleteConfirmGameId,
  deleteLoading,
  deleteError,
  editGameId,
  editForm,
  editLoading,
  editError,
  onCreateGame,
  onCancelCreate,
  onFormChange,
  onSubmitGame,
  onViewGame,
  onRequestDeleteGame,
  onCancelDeleteGame,
  onConfirmDeleteGame,
  onRequestEditGame,
  onCancelEditGame,
  onEditFormChange,
  onSubmitEditGame,
}: TeamGamesPresentationProps) => {
  const deleteDialogTitleId = useId();
  const deleteDialogDescriptionId = useId();
  const editDialogTitleId = useId();
  const editFormatSelectId = useId();
  const editDurationInputId = useId();

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="h-44 animate-pulse rounded-2xl bg-slate-200/80 dark:bg-slate-700/80"
          />
        ))}
      </div>
    );
  }

  const formatOptions = gameFormats.map((format) => ({
    value: format.id,
    label: format.name,
  }));

  const getStatusColor = (status: string) => {
    if (isLiveGameStatus(status))
      return 'bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-200';
    switch (status) {
      case 'SCHEDULED':
        return 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200';
      case 'CANCELLED':
        return 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200';
      default:
        return 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200';
    }
  };

  const getActionLabel = (status: string) => {
    if (isLiveGameStatus(status)) return 'Continue tracking';
    return status === 'SCHEDULED' ? 'Start game' : 'View game';
  };

  /** Score as home – away, matching the game page; dashes until kickoff. */
  const getScore = (game: GameInfo) => {
    if (game.status === 'SCHEDULED' || game.status === 'CANCELLED') return '—';
    const home = findGameTeam(game.teams, 'home')?.finalScore ?? 0;
    const away = findGameTeam(game.teams, 'away')?.finalScore ?? 0;
    return `${home} – ${away}`;
  };

  const getOpponentTeam = (game: GameInfo) => {
    return game.teams.find((gt) => gt.team.id !== teamId)?.team;
  };

  const isHomeTeam = (game: GameInfo) => {
    return game.currentTeamType === 'home';
  };

  const scheduledGames = games.filter(
    (game) => game.status === 'SCHEDULED',
  ).length;
  const completedGames = games.filter(
    (game) => game.status === 'COMPLETED',
  ).length;

  const deleteConfirmGame = games.find(
    (game) => game.id === deleteConfirmGameId,
  );

  const editingGame = games.find((game) => game.id === editGameId);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-black text-slate-950 dark:text-slate-50">
              Games
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Schedule matches, then jump straight into tracking when it is
              time.
            </p>
          </div>
          <button
            onClick={onCreateGame}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            <span aria-hidden="true">⚽</span>
            <span>Create Game</span>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-xl bg-slate-50 p-3 sm:p-4 dark:bg-slate-950">
            <div className="text-2xl font-black text-slate-950 dark:text-slate-50">
              {games.length}
            </div>
            <div className="text-sm text-slate-500 dark:text-slate-400">
              total games
            </div>
          </div>
          <div className="rounded-xl bg-blue-50 p-3 sm:p-4 dark:bg-blue-950/40">
            <div className="text-2xl font-black text-blue-900 dark:text-blue-100">
              {scheduledGames}
            </div>
            <div className="text-sm text-blue-700 dark:text-blue-300">
              scheduled
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50 p-3 sm:p-4 dark:bg-emerald-950/40">
            <div className="text-2xl font-black text-emerald-900 dark:text-emerald-100">
              {completedGames}
            </div>
            <div className="text-sm text-emerald-700 dark:text-emerald-300">
              completed
            </div>
          </div>
        </div>
      </section>

      {showCreateForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900">
            <div className="border-b border-slate-200 px-6 py-5 dark:border-slate-700">
              <h3 className="text-xl font-black text-slate-950 dark:text-slate-50">
                Create New Game
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Pick the opponent, venue, and format. You can fill in deeper
                details later.
              </p>
            </div>

            <div className="space-y-4 px-6 py-5">
              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Opponent Team
                </label>
                <select
                  value={gameForm.opponentTeamId}
                  onChange={(e) =>
                    onFormChange('opponentTeamId', e.target.value)
                  }
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
                  required
                >
                  <option value="">Select opponent...</option>
                  {availableOpponents.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name}
                    </option>
                  ))}
                </select>
              </div>

              <fieldset>
                <legend className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Venue
                </legend>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Home', value: true, icon: '🏠' },
                    { label: 'Away', value: false, icon: '✈️' },
                  ].map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      onClick={() => onFormChange('isHome', option.value)}
                      className={`min-h-[44px] rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                        gameForm.isHome === option.value
                          ? 'border-blue-500 bg-blue-50 text-blue-800 ring-2 ring-blue-100 dark:bg-blue-950/40 dark:text-blue-200 dark:ring-blue-900'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="mr-2" aria-hidden="true">
                        {option.icon}
                      </span>
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Game Format
                  </label>
                  <select
                    value={gameForm.gameFormatId}
                    onChange={(e) =>
                      onFormChange('gameFormatId', e.target.value)
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
                  >
                    <option value="">Select format</option>
                    {formatOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Duration
                  </label>
                  <input
                    type="number"
                    value={gameForm.duration}
                    onChange={(e) =>
                      onFormChange('duration', parseInt(e.target.value) || 90)
                    }
                    min="1"
                    max="120"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
                  />
                </div>
              </div>
            </div>

            {error && (
              <div className="mx-6 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="flex flex-col-reverse gap-3 border-t border-slate-200 px-6 py-5 sm:flex-row sm:justify-end dark:border-slate-700">
              <button
                onClick={onCancelCreate}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={onSubmitGame}
                disabled={
                  !gameForm.opponentTeamId ||
                  !gameForm.gameFormatId ||
                  createLoading
                }
                className="min-h-[44px] rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {createLoading ? 'Creating...' : 'Create Game'}
              </button>
            </div>
          </div>
        </div>
      )}

      {games.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm dark:border-slate-600 dark:bg-slate-900">
          <div className="text-5xl" aria-hidden="true">
            ⚽
          </div>
          <h3 className="mt-4 text-xl font-black text-slate-950 dark:text-slate-50">
            No games yet
          </h3>
          <p className="mx-auto mt-2 max-w-md text-slate-500 dark:text-slate-400">
            Create the first game to unlock lineup tracking, stats, and match
            history.
          </p>
          <button
            onClick={onCreateGame}
            className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            Create first game
          </button>
        </div>
      ) : (
        <GameSections
          games={groupGames(games)}
          gridClassName="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
          renderGame={(game) => {
            const opponent = getOpponentTeam(game);
            const isHome = isHomeTeam(game);

            return (
              // Not a <button> because it hosts the nested delete button below;
              // nested interactive elements are invalid HTML.
              <div
                key={game.id}
                role="button"
                tabIndex={0}
                className="group relative rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-700"
                onClick={() => onViewGame(game.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onViewGame(game.id);
                  }
                }}
              >
                <div className="absolute right-3 top-3 flex items-center gap-1">
                  {game.status === EDITABLE_GAME_STATUS && (
                    <button
                      type="button"
                      aria-label={`Edit game format vs ${opponent?.name || 'Unknown opponent'}`}
                      className="rounded-full p-1.5 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-slate-500 dark:hover:bg-blue-900/40 dark:hover:text-blue-400"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestEditGame(game.id);
                      }}
                    >
                      <span aria-hidden="true">✏️</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Delete game vs ${opponent?.name || 'Unknown opponent'}`}
                    className="rounded-full p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-red-500 dark:text-slate-500 dark:hover:bg-red-900/40 dark:hover:text-red-400"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestDeleteGame(game.id);
                    }}
                  >
                    <span aria-hidden="true">🗑️</span>
                  </button>
                </div>

                <div className="mb-4 flex items-center justify-between gap-3 pr-16">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-bold ${getStatusColor(game.status)}`}
                  >
                    {getGameStatusLabel(game.status)}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                    {game.format?.name || 'Unknown Format'}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-2xl dark:bg-slate-800">
                    {isHome ? '🏠' : '✈️'}
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-black text-slate-950 dark:text-slate-50">
                      {isHome ? 'vs' : 'at'}{' '}
                      {opponent?.name || 'Unknown opponent'}
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {formatGameDate(game.scheduledStart)}
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                    <div className="text-slate-500 dark:text-slate-400">
                      Score (home – away)
                    </div>
                    <div className="mt-1 font-black text-slate-950 dark:text-slate-50">
                      {getScore(game)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                    <div className="text-slate-500 dark:text-slate-400">
                      Created
                    </div>
                    <div className="mt-1 font-semibold text-slate-950 dark:text-slate-50">
                      {new Date(game.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-4 text-sm font-semibold text-blue-700 group-hover:text-blue-900 dark:border-slate-800 dark:text-blue-300 dark:group-hover:text-blue-100">
                  {getActionLabel(game.status)} →
                </div>
              </div>
            );
          }}
        />
      )}

      {deleteConfirmGame && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={deleteDialogTitleId}
          aria-describedby={deleteDialogDescriptionId}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900">
            <div className="px-6 py-5">
              <h3
                id={deleteDialogTitleId}
                className="text-xl font-black text-slate-950 dark:text-slate-50"
              >
                Delete this game?
              </h3>
              <p
                id={deleteDialogDescriptionId}
                className="mt-2 text-sm text-slate-500 dark:text-slate-400"
              >
                {isHomeTeam(deleteConfirmGame) ? 'vs' : 'at'}{' '}
                {getOpponentTeam(deleteConfirmGame)?.name || 'Unknown opponent'}{' '}
                &mdash; {formatGameDate(deleteConfirmGame.scheduledStart)}. This
                can&apos;t be undone.
              </p>
            </div>

            {deleteError && (
              <div className="mx-6 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                {deleteError}
              </div>
            )}

            <div className="mt-2 flex flex-col-reverse gap-3 border-t border-slate-200 px-6 py-5 sm:flex-row sm:justify-end dark:border-slate-700">
              <button
                onClick={onCancelDeleteGame}
                disabled={deleteLoading}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={onConfirmDeleteGame}
                disabled={deleteLoading}
                className="min-h-[44px] rounded-xl bg-red-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {deleteLoading ? 'Deleting...' : 'Delete game'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editingGame && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={editDialogTitleId}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900">
            <div className="border-b border-slate-200 px-6 py-5 dark:border-slate-700">
              <h3
                id={editDialogTitleId}
                className="text-xl font-black text-slate-950 dark:text-slate-50"
              >
                Edit Game Format
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Only available before the game starts.
              </p>
            </div>

            <div className="grid gap-4 px-6 py-5 sm:grid-cols-[1fr_140px]">
              <div>
                <label
                  htmlFor={editFormatSelectId}
                  className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-300"
                >
                  Game Format
                </label>
                <select
                  id={editFormatSelectId}
                  value={editForm.gameFormatId}
                  onChange={(e) =>
                    onEditFormChange('gameFormatId', e.target.value)
                  }
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
                >
                  <option value="">Select format</option>
                  {formatOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor={editDurationInputId}
                  className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-300"
                >
                  Duration
                </label>
                <input
                  id={editDurationInputId}
                  type="number"
                  value={editForm.duration}
                  onChange={(e) =>
                    onEditFormChange('duration', parseInt(e.target.value) || 1)
                  }
                  min="1"
                  max="120"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
                />
              </div>
            </div>

            {editError && (
              <div className="mx-6 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                {editError}
              </div>
            )}

            <div className="flex flex-col-reverse gap-3 border-t border-slate-200 px-6 py-5 sm:flex-row sm:justify-end dark:border-slate-700">
              <button
                onClick={onCancelEditGame}
                disabled={editLoading}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={onSubmitEditGame}
                disabled={
                  !editForm.gameFormatId || editForm.duration < 1 || editLoading
                }
                className="min-h-[44px] rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {editLoading ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
