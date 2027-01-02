import { Search, Users } from 'lucide-react';
import { useState } from 'react';

import { Player, Team } from '../../types';

interface RosterViewPresentationProps {
  homeTeam: Team;
  awayTeam: Team;
  homeTeamName: string;
  awayTeamName: string;
}

export const RosterViewPresentation = ({
  homeTeam,
  awayTeam,
  homeTeamName,
  awayTeamName,
}: RosterViewPresentationProps) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTeam, setActiveTeam] = useState<'home' | 'away' | 'both'>(
    'both',
  );

  const filterPlayers = (players: Player[], teamName: string) => {
    return players.filter((player) => {
      const matchesSearch =
        player.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        player.jersey.toString().includes(searchTerm) ||
        player.position.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesSearch;
    });
  };

  const getDisplayPlayers = () => {
    const homeFiltered = filterPlayers(homeTeam.players, homeTeamName);
    const awayFiltered = filterPlayers(awayTeam.players, awayTeamName);

    switch (activeTeam) {
      case 'home':
        return [
          { team: 'home', teamName: homeTeamName, players: homeFiltered },
        ];
      case 'away':
        return [
          { team: 'away', teamName: awayTeamName, players: awayFiltered },
        ];
      case 'both':
      default:
        return [
          { team: 'home', teamName: homeTeamName, players: homeFiltered },
          { team: 'away', teamName: awayTeamName, players: awayFiltered },
        ];
    }
  };

  const PlayerRosterCard = ({
    player,
    teamColor,
  }: {
    player: Player;
    teamColor: string;
  }) => (
    <div className="rounded-xl border-2 border-gray-200 bg-white p-6 transition-shadow hover:shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-col items-center space-y-4 text-center">
        {/* Large Player Photo */}
        <div className="relative">
          {player.photo ? (
            <img
              src={player.photo}
              alt={`${player.name} photo`}
              className="h-40 w-32 rounded-xl border-4 border-gray-300 object-cover shadow-md dark:border-slate-600"
            />
          ) : (
            <div className="flex h-40 w-32 flex-col items-center justify-center rounded-xl border-4 border-gray-400 bg-gray-300 text-gray-600 shadow-md dark:border-slate-500 dark:bg-slate-600 dark:text-slate-400">
              <span className="text-4xl font-bold">#{player.jersey}</span>
              <span className="mt-2 text-sm">No Photo</span>
            </div>
          )}
          {/* Jersey Number Badge */}
          <div
            className={`absolute -right-2 -top-2 ${teamColor} flex h-12 w-12 items-center justify-center rounded-full text-lg font-bold text-white shadow-lg`}
          >
            {player.jersey}
          </div>
        </div>

        {/* Player Info */}
        <div className="space-y-2">
          <h3 className="text-xl font-bold text-gray-800 dark:text-slate-200">
            {player.name}
          </h3>
          <p className="text-lg font-medium text-gray-600 dark:text-slate-400">
            {player.position}
          </p>
          <div className="flex items-center justify-center space-x-2">
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-medium ${
                player.isOnField
                  ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'
                  : 'bg-gray-100 text-gray-800 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {player.isOnField ? '🏃 On Field' : '🪑 Bench'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  const displayTeams = getDisplayPlayers();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-lg bg-white p-6 shadow-sm dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Users className="h-6 w-6 text-blue-600 dark:text-blue-400" />
            <h2 className="text-2xl font-bold text-gray-800 dark:text-slate-200">
              Team Roster
            </h2>
          </div>

          {/* Team Filter Buttons */}
          <div className="flex space-x-2">
            <button
              onClick={() => setActiveTeam('both')}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                activeTeam === 'both'
                  ? 'bg-purple-600 text-white'
                  : 'bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-500'
              }`}
            >
              Both Teams
            </button>
            <button
              onClick={() => setActiveTeam('home')}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                activeTeam === 'home'
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-500'
              }`}
            >
              {homeTeamName}
            </button>
            <button
              onClick={() => setActiveTeam('away')}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                activeTeam === 'away'
                  ? 'bg-red-600 text-white'
                  : 'bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-500'
              }`}
            >
              {awayTeamName}
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="absolute left-3 top-3 h-5 w-5 text-gray-400 dark:text-slate-500" />
          <input
            type="text"
            placeholder="Search by name, jersey number, or position..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-lg border border-gray-300 py-3 pl-10 pr-4 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
          />
        </div>
      </div>

      {/* Player Grids */}
      {displayTeams.map(({ team, teamName, players }) => {
        if (players.length === 0) return null;

        const teamColorClass = team === 'home' ? 'bg-blue-600' : 'bg-red-600';
        const headerColorClass =
          team === 'home'
            ? 'text-blue-700 dark:text-blue-300'
            : 'text-red-700 dark:text-red-300';

        return (
          <div key={team} className="space-y-4">
            {activeTeam === 'both' && (
              <h3
                className={`text-xl font-bold ${headerColorClass} flex items-center`}
              >
                <span
                  className={`h-4 w-4 rounded-full ${teamColorClass} mr-3`}
                ></span>
                {teamName} ({players.length} players)
              </h3>
            )}

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {players.map((player) => (
                <PlayerRosterCard
                  key={player.id}
                  player={player}
                  teamColor={teamColorClass}
                />
              ))}
            </div>
          </div>
        );
      })}

      {/* No Results Message */}
      {displayTeams.every(({ players }) => players.length === 0) && (
        <div className="py-12 text-center">
          <Users className="mx-auto mb-4 h-16 w-16 text-gray-300 dark:text-slate-600" />
          <p className="text-xl text-gray-500 dark:text-slate-400">
            No players found
          </p>
          <p className="text-gray-400 dark:text-slate-500">
            Try adjusting your search or filter
          </p>
        </div>
      )}
    </div>
  );
};
