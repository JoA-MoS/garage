import { TeamWithGames } from '../../services/teams-graphql.service';
import { UIPlayer, UICreatePlayerInput } from '../types/ui.types';

interface AddPlayersPresentationProps {
  team: TeamWithGames;
  players: UIPlayer[];
  selectedPlayersWithJerseys: { playerId: string; jersey: number }[];
  playersLoading: boolean;
  createPlayerLoading: boolean;
  addPlayerLoading: boolean;
  createPlayerError?: string;
  addPlayerError?: string;
  onCreatePlayer: (playerData: UICreatePlayerInput) => void;
  onPlayerSelection: (
    playerId: string,
    isSelected: boolean,
    jersey?: number,
  ) => void;
  onJerseyChange?: (playerId: string, jersey: number) => void;
  onFinish: () => void;
  onBack: () => void;
  onSkip: () => void;
  isTabMode?: boolean;
}

export const AddPlayersPresentation = ({
  team,
  players,
  selectedPlayersWithJerseys,
  playersLoading,
  createPlayerLoading,
  addPlayerLoading,
  createPlayerError,
  addPlayerError,
  onCreatePlayer,
  onPlayerSelection,
  onJerseyChange,
  onFinish,
  onBack,
  onSkip,
  isTabMode = false,
}: AddPlayersPresentationProps) => {
  const isLoading = createPlayerLoading || addPlayerLoading;

  return (
    <div className={isTabMode ? '' : 'mx-auto max-w-4xl p-6'}>
      <div
        className={
          isTabMode ? '' : 'rounded-lg bg-white shadow-lg dark:bg-slate-900'
        }
      >
        {/* Header - only show if not in tab mode */}
        {!isTabMode && (
          <div className="border-b border-gray-200 px-6 py-4 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">
                  Add Players to {team.name}
                </h1>
                <p className="mt-1 text-gray-600 dark:text-slate-400">
                  Select existing players or create new ones for your team
                </p>
              </div>
              <div className="flex items-center space-x-2 text-sm text-gray-500 dark:text-slate-400">
                <span className="rounded-full bg-blue-100 px-2 py-1 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200">
                  Step 3 of 3
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Progress Bar - only show if not in tab mode */}
        {!isTabMode && (
          <div className="px-6 py-2">
            <div className="flex items-center space-x-4">
              <div className="flex items-center">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-green-600 text-sm font-medium text-white">
                  ✓
                </div>
                <span className="ml-2 text-sm font-medium text-green-600 dark:text-green-400">
                  Team Info
                </span>
              </div>
              <div className="h-0.5 flex-1 bg-green-200 dark:bg-green-800/50"></div>
              <div className="flex items-center">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-green-600 text-sm font-medium text-white">
                  ✓
                </div>
                <span className="ml-2 text-sm font-medium text-green-600 dark:text-green-400">
                  Configuration
                </span>
              </div>
              <div className="h-0.5 flex-1 bg-green-200 dark:bg-green-800/50"></div>
              <div className="flex items-center">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-sm font-medium text-white">
                  3
                </div>
                <span className="ml-2 text-sm font-medium text-blue-600 dark:text-blue-400">
                  Add Players
                </span>
              </div>
            </div>
          </div>
        )}

        <div className={isTabMode ? 'space-y-6' : 'px-6 py-6'}>
          <div className="rounded-md border border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-950/40">
            <h3 className="mb-2 text-lg font-medium text-green-900 dark:text-green-100">
              Add Players
            </h3>
            <p className="mb-4 text-green-800 dark:text-green-200">
              Select players from the list below and assign jersey numbers.
            </p>
            <p className="text-sm text-green-600 dark:text-green-400">
              Each player must have a unique jersey number for the team.
            </p>
          </div>

          {/* Player Selection */}
          {playersLoading ? (
            <div className="flex items-center justify-center py-8">
              <svg
                className="-ml-1 mr-3 h-8 w-8 animate-spin text-blue-600 dark:text-blue-400"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                ></circle>
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
              <span className="text-gray-600 dark:text-slate-400">
                Loading players...
              </span>
            </div>
          ) : players.length === 0 ? (
            <div className="rounded-md border border-yellow-200 bg-yellow-50 p-4 dark:border-yellow-800 dark:bg-yellow-950/40">
              <h4 className="mb-2 font-medium text-yellow-800 dark:text-yellow-200">
                No Players Available
              </h4>
              <p className="text-sm text-yellow-700 dark:text-yellow-300">
                There are no players in the system yet. You'll need to create
                players first.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-900">
              <div className="border-b border-gray-200 bg-gray-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-950">
                <h4 className="text-sm font-medium text-gray-900 dark:text-slate-100">
                  Available Players ({players.length})
                </h4>
              </div>
              <div className="max-h-64 overflow-y-auto">
                {players.map((player) => {
                  const isSelected = selectedPlayersWithJerseys.some(
                    (selected) => selected.playerId === player.id,
                  );
                  const selectedPlayer = selectedPlayersWithJerseys.find(
                    (selected) => selected.playerId === player.id,
                  );
                  const jerseyNumber = selectedPlayer?.jersey || '';

                  return (
                    <div
                      key={player.id}
                      className={`flex items-center justify-between border-b border-gray-100 p-4 last:border-b-0 hover:bg-gray-50 dark:border-slate-800 dark:hover:bg-slate-800 ${
                        isSelected ? 'bg-blue-50 dark:bg-blue-950/40' : ''
                      }`}
                    >
                      <div className="flex items-center">
                        <input
                          type="checkbox"
                          id={`player-${player.id}`}
                          checked={isSelected}
                          onChange={(e) =>
                            onPlayerSelection(
                              player.id,
                              e.target.checked,
                              jerseyNumber as number,
                            )
                          }
                          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600 dark:text-blue-400"
                        />
                        <label
                          htmlFor={`player-${player.id}`}
                          className="ml-3 flex-1 cursor-pointer"
                        >
                          <div className="text-sm font-medium text-gray-900 dark:text-slate-100">
                            {player.name ||
                              `${player.firstName} ${player.lastName}`}
                          </div>
                          {player.position && (
                            <div className="text-xs text-gray-500 dark:text-slate-400">
                              Position: {player.position}
                            </div>
                          )}
                        </label>
                      </div>

                      {isSelected && (
                        <div className="ml-4 flex items-center">
                          <label
                            htmlFor={`jersey-${player.id}`}
                            className="mr-2 text-xs text-gray-600 dark:text-slate-400"
                          >
                            Jersey #:
                          </label>
                          <input
                            type="number"
                            id={`jersey-${player.id}`}
                            min="1"
                            max="99"
                            value={jerseyNumber}
                            onChange={(e) => {
                              const newJersey = parseInt(e.target.value) || 0;
                              if (onJerseyChange) {
                                onJerseyChange(player.id, newJersey);
                              }
                            }}
                            className="w-16 rounded-md border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:ring-blue-500 dark:border-slate-600"
                            placeholder="##"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Error Messages */}
          {createPlayerError && (
            <div className="rounded-md border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/40">
              <div className="flex">
                <div className="text-red-400">
                  <svg
                    className="h-5 w-5"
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
                  <h3 className="text-sm font-medium text-red-800 dark:text-red-200">
                    Create Player Error
                  </h3>
                  <div className="mt-1 text-sm text-red-700 dark:text-red-300">
                    {createPlayerError}
                  </div>
                </div>
              </div>
            </div>
          )}

          {addPlayerError && (
            <div className="rounded-md border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/40">
              <div className="flex">
                <div className="text-red-400">
                  <svg
                    className="h-5 w-5"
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
                  <h3 className="text-sm font-medium text-red-800 dark:text-red-200">
                    Add Player Error
                  </h3>
                  <div className="mt-1 text-sm text-red-700 dark:text-red-300">
                    {addPlayerError}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Actions */}
          <div
            className={`mt-8 flex items-center justify-between pt-6 ${
              isTabMode ? '' : 'border-t border-gray-200 dark:border-slate-700'
            }`}
          >
            <button
              onClick={onBack}
              disabled={isLoading}
              className="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {isTabMode ? '← Previous' : '← Back to Configuration'}
            </button>

            <div className="flex space-x-3">
              <button
                onClick={onSkip}
                disabled={isLoading}
                className="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {isTabMode ? 'Skip' : 'Skip for Now'}
              </button>
              <button
                onClick={onFinish}
                disabled={isLoading || selectedPlayersWithJerseys.length === 0}
                className="inline-flex items-center rounded-md border border-transparent bg-green-600 px-6 py-2 text-sm font-medium text-white shadow-sm hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {addPlayerLoading ? (
                  <>
                    <svg
                      className="-ml-1 mr-3 h-4 w-4 animate-spin text-white"
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      ></circle>
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      ></path>
                    </svg>
                    Adding Players...
                  </>
                ) : isTabMode ? (
                  `Complete (${selectedPlayersWithJerseys.length} selected)`
                ) : (
                  `Finish Setup (${selectedPlayersWithJerseys.length} selected)`
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
