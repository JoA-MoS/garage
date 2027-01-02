import {
  Calendar,
  Download,
  Trash2,
  Trophy,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useState } from 'react';

import { GameResult, SeasonStats } from '../../services/game-history.service';

interface HistoryTabPresentationProps {
  gameHistory: GameResult[];
  seasonStats: SeasonStats[];
  isLoading: boolean;
  onDeleteGame: (gameId: string) => void;
  onExportGame: (gameId: string) => void;
  onExportSeason: () => void;
  onClearAllData: () => void;
  getTeamAnalytics: () => {
    winLossRecord: { wins: number; losses: number; draws: number };
    averageScore: number;
    topScorers: { name: string; goals: number }[];
    topAssists: { name: string; assists: number }[];
  };
}

export const HistoryTabPresentation = ({
  gameHistory,
  seasonStats,
  isLoading,
  onDeleteGame,
  onExportGame,
  onExportSeason,
  onClearAllData,
  getTeamAnalytics,
}: HistoryTabPresentationProps) => {
  const [activeView, setActiveView] = useState<
    'games' | 'season' | 'analytics'
  >('games');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(
    null,
  );

  const analytics = getTeamAnalytics();

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatDuration = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-4 border-blue-500 border-t-transparent"></div>
          <p className="text-gray-600 dark:text-slate-400">
            Loading game history...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with Navigation */}
      <div className="rounded-lg bg-white p-6 shadow-sm dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center text-2xl font-bold text-gray-800 dark:text-slate-200">
            <Calendar className="mr-3 h-6 w-6 text-blue-600 dark:text-blue-400" />
            Game History & Analytics
          </h2>

          <div className="flex space-x-2">
            <button
              onClick={onExportSeason}
              className="flex items-center space-x-2 rounded-lg bg-green-600 px-4 py-2 text-sm text-white hover:bg-green-700"
            >
              <Download className="h-4 w-4" />
              <span>Export Season</span>
            </button>
            {gameHistory.length > 0 && (
              <button
                onClick={onClearAllData}
                className="flex items-center space-x-2 rounded-lg bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700"
              >
                <Trash2 className="h-4 w-4" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex space-x-1 rounded-lg bg-gray-100 p-1 dark:bg-slate-800">
          <button
            onClick={() => setActiveView('games')}
            className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              activeView === 'games'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                : 'text-gray-600 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Game History ({gameHistory.length})
          </button>
          <button
            onClick={() => setActiveView('season')}
            className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              activeView === 'season'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                : 'text-gray-600 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Season Stats
          </button>
          <button
            onClick={() => setActiveView('analytics')}
            className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              activeView === 'analytics'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                : 'text-gray-600 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Analytics
          </button>
        </div>
      </div>

      {/* Content Based on Active View */}
      {activeView === 'games' && (
        <div className="space-y-4">
          {gameHistory.length === 0 ? (
            <div className="rounded-lg bg-white py-12 text-center shadow-sm dark:bg-slate-900">
              <Calendar className="mx-auto mb-4 h-16 w-16 text-gray-300 dark:text-slate-600" />
              <p className="text-xl text-gray-500 dark:text-slate-400">
                No games played yet
              </p>
              <p className="text-gray-400 dark:text-slate-500">
                Complete a game to see it here
              </p>
            </div>
          ) : (
            gameHistory.map((game) => (
              <div
                key={game.id}
                className="rounded-lg bg-white p-6 shadow-sm dark:bg-slate-900"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-800 dark:text-slate-200">
                      {game.homeTeam.name} vs {game.awayTeam.name}
                    </h3>
                    <p className="text-sm text-gray-600 dark:text-slate-400">
                      {formatDate(game.date)}
                    </p>
                  </div>
                  <div className="flex items-center space-x-4">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                        {game.homeTeam.score} - {game.awayTeam.score}
                      </div>
                      <div className="text-sm text-gray-600 dark:text-slate-400">
                        {formatDuration(game.duration)}
                      </div>
                    </div>
                    <div className="flex space-x-2">
                      <button
                        onClick={() => onExportGame(game.id)}
                        className="flex items-center space-x-1 rounded bg-blue-100 px-3 py-1 text-sm text-blue-700 hover:bg-blue-200 dark:bg-blue-900/40 dark:text-blue-300 dark:hover:bg-blue-800/60"
                      >
                        <Download className="h-4 w-4" />
                        <span>Export</span>
                      </button>
                      <button
                        onClick={() => setShowDeleteConfirm(game.id)}
                        className="flex items-center space-x-1 rounded bg-red-100 px-3 py-1 text-sm text-red-700 hover:bg-red-200 dark:bg-red-900/40 dark:text-red-300 dark:hover:bg-red-800/60"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Game Stats Summary */}
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <h4 className="mb-2 font-medium text-gray-700 dark:text-slate-300">
                      {game.homeTeam.name}
                    </h4>
                    <div className="space-y-1 text-gray-600 dark:text-slate-400">
                      <p>
                        Goals:{' '}
                        {game.goals.filter((g) => g.team === 'home').length}
                      </p>
                      <p>Players: {game.homeTeam.players.length}</p>
                    </div>
                  </div>
                  <div>
                    <h4 className="mb-2 font-medium text-gray-700 dark:text-slate-300">
                      {game.awayTeam.name}
                    </h4>
                    <div className="space-y-1 text-gray-600 dark:text-slate-400">
                      <p>
                        Goals:{' '}
                        {game.goals.filter((g) => g.team === 'away').length}
                      </p>
                      <p>Players: {game.awayTeam.players.length}</p>
                    </div>
                  </div>
                </div>

                {/* Delete Confirmation */}
                {showDeleteConfirm === game.id && (
                  <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/40">
                    <p className="mb-3 text-red-800 dark:text-red-200">
                      Are you sure you want to delete this game? This action
                      cannot be undone.
                    </p>
                    <div className="flex space-x-2">
                      <button
                        onClick={() => {
                          onDeleteGame(game.id);
                          setShowDeleteConfirm(null);
                        }}
                        className="rounded bg-red-600 px-3 py-1 text-sm text-white hover:bg-red-700"
                      >
                        Delete
                      </button>
                      <button
                        onClick={() => setShowDeleteConfirm(null)}
                        className="rounded bg-gray-300 px-3 py-1 text-sm text-gray-700 hover:bg-gray-400 dark:bg-slate-600 dark:text-slate-300"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {activeView === 'season' && (
        <div className="rounded-lg bg-white p-6 shadow-sm dark:bg-slate-900">
          {seasonStats.length === 0 ? (
            <div className="py-12 text-center">
              <Users className="mx-auto mb-4 h-16 w-16 text-gray-300 dark:text-slate-600" />
              <p className="text-xl text-gray-500 dark:text-slate-400">
                No season data yet
              </p>
              <p className="text-gray-400 dark:text-slate-500">
                Play some games to see season statistics
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-slate-700">
                    <th className="px-4 py-3 text-left text-sm font-medium text-gray-700 dark:text-slate-300">
                      Player
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-gray-700 dark:text-slate-300">
                      Position
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-gray-700 dark:text-slate-300">
                      Games
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-gray-700 dark:text-slate-300">
                      Avg Time
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-gray-700 dark:text-slate-300">
                      Goals
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-gray-700 dark:text-slate-300">
                      Assists
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-gray-700 dark:text-slate-300">
                      Total Time
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {seasonStats.map((stat) => (
                    <tr
                      key={stat.playerId}
                      className="border-b border-gray-100 hover:bg-gray-50 dark:border-slate-800 dark:hover:bg-slate-800"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center space-x-3">
                          {stat.photo ? (
                            <img
                              src={stat.photo}
                              alt={`${stat.name} photo`}
                              className="h-8 w-8 rounded-full object-cover"
                            />
                          ) : (
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-300 text-xs font-bold dark:bg-slate-600">
                              #{stat.jersey}
                            </div>
                          )}
                          <div>
                            <p className="font-medium text-gray-800 dark:text-slate-200">
                              #{stat.jersey} {stat.name}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600 dark:text-slate-400">
                        {stat.position}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600 dark:text-slate-400">
                        {stat.gamesPlayed}
                      </td>
                      <td className="px-4 py-3 font-mono text-sm text-gray-600 dark:text-slate-400">
                        {formatDuration(stat.averagePlayTime)}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-blue-600 dark:text-blue-400">
                        {stat.totalGoals}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-purple-600 dark:text-purple-400">
                        {stat.totalAssists}
                      </td>
                      <td className="px-4 py-3 font-mono text-sm text-gray-600 dark:text-slate-400">
                        {formatDuration(stat.totalPlayTime)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeView === 'analytics' && (
        <div className="space-y-6">
          {gameHistory.length === 0 ? (
            <div className="rounded-lg bg-white py-12 text-center shadow-sm dark:bg-slate-900">
              <TrendingUp className="mx-auto mb-4 h-16 w-16 text-gray-300 dark:text-slate-600" />
              <p className="text-xl text-gray-500 dark:text-slate-400">
                No analytics data yet
              </p>
              <p className="text-gray-400 dark:text-slate-500">
                Play some games to see performance analytics
              </p>
            </div>
          ) : (
            <>
              {/* Team Analytics */}
              <div className="rounded-lg bg-white p-6 shadow-sm dark:bg-slate-900">
                <h3 className="mb-4 flex items-center text-lg font-semibold text-gray-800 dark:text-slate-200">
                  <Trophy className="mr-2 h-5 w-5 text-yellow-600 dark:text-yellow-400" />
                  Team Performance
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                  <div className="rounded-lg bg-green-50 p-4 text-center dark:bg-green-950/40">
                    <div className="text-2xl font-bold text-green-600 dark:text-green-400">
                      {analytics.winLossRecord.wins}
                    </div>
                    <div className="text-sm text-gray-600 dark:text-slate-400">
                      Wins
                    </div>
                  </div>
                  <div className="rounded-lg bg-red-50 p-4 text-center dark:bg-red-950/40">
                    <div className="text-2xl font-bold text-red-600 dark:text-red-400">
                      {analytics.winLossRecord.losses}
                    </div>
                    <div className="text-sm text-gray-600 dark:text-slate-400">
                      Losses
                    </div>
                  </div>
                  <div className="rounded-lg bg-gray-50 p-4 text-center dark:bg-slate-950">
                    <div className="text-2xl font-bold text-gray-600 dark:text-slate-400">
                      {analytics.winLossRecord.draws}
                    </div>
                    <div className="text-sm text-gray-600 dark:text-slate-400">
                      Draws
                    </div>
                  </div>
                  <div className="rounded-lg bg-blue-50 p-4 text-center dark:bg-blue-950/40">
                    <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                      {analytics.averageScore.toFixed(1)}
                    </div>
                    <div className="text-sm text-gray-600 dark:text-slate-400">
                      Avg Score
                    </div>
                  </div>
                </div>
              </div>

              {/* Top Performers */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-lg bg-white p-6 shadow-sm dark:bg-slate-900">
                  <h3 className="mb-4 text-lg font-semibold text-gray-800 dark:text-slate-200">
                    Top Scorers
                  </h3>
                  <div className="space-y-3">
                    {analytics.topScorers.map((scorer, index) => (
                      <div
                        key={scorer.name}
                        className="flex items-center justify-between"
                      >
                        <div className="flex items-center space-x-3">
                          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-600 dark:bg-blue-900/40 dark:text-blue-400">
                            {index + 1}
                          </div>
                          <span className="font-medium text-gray-800 dark:text-slate-200">
                            {scorer.name}
                          </span>
                        </div>
                        <span className="font-bold text-blue-600 dark:text-blue-400">
                          {scorer.goals}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg bg-white p-6 shadow-sm dark:bg-slate-900">
                  <h3 className="mb-4 text-lg font-semibold text-gray-800 dark:text-slate-200">
                    Top Assists
                  </h3>
                  <div className="space-y-3">
                    {analytics.topAssists.map((assist, index) => (
                      <div
                        key={assist.name}
                        className="flex items-center justify-between"
                      >
                        <div className="flex items-center space-x-3">
                          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-purple-100 text-xs font-bold text-purple-600 dark:bg-purple-900/40 dark:text-purple-400">
                            {index + 1}
                          </div>
                          <span className="font-medium text-gray-800 dark:text-slate-200">
                            {assist.name}
                          </span>
                        </div>
                        <span className="font-bold text-purple-600 dark:text-purple-400">
                          {assist.assists}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
