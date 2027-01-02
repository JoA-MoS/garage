import { Plus, X } from 'lucide-react';

import { Player } from '../types';

interface TeamEntryProps {
  teamName: string;
  players: Player[];
  positions: string[];
  onTeamNameChange: (name: string) => void;
  onPlayersChange: (players: Player[]) => void;
}

export const TeamEntry = ({
  teamName,
  players,
  positions,
  onTeamNameChange,
  onPlayersChange,
}: TeamEntryProps) => {
  const addPlayer = () => {
    const newId = Math.max(0, ...players.map((p) => p.id)) + 1;
    const newPlayer: Player = {
      id: newId,
      name: '',
      jersey: getNextAvailableJersey(),
      position: positions[0] || 'Player',
      depthRank: players.length + 1,
      playTime: 0,
      isOnField: players.length < 11, // First 11 players start on field
    };
    onPlayersChange([...players, newPlayer]);
  };

  const removePlayer = (playerId: number) => {
    onPlayersChange(players.filter((p) => p.id !== playerId));
  };

  const updatePlayer = (playerId: number, field: keyof Player, value: any) => {
    onPlayersChange(
      players.map((player) =>
        player.id === playerId ? { ...player, [field]: value } : player,
      ),
    );
  };

  const getNextAvailableJersey = (): number => {
    const usedNumbers = new Set(players.map((p) => p.jersey));
    for (let i = 1; i <= 99; i++) {
      if (!usedNumbers.has(i)) {
        return i;
      }
    }
    return 1;
  };

  const isJerseyTaken = (jersey: number, currentPlayerId: number): boolean => {
    return players.some((p) => p.jersey === jersey && p.id !== currentPlayerId);
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-4">
        <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-slate-300">
          Team Name
        </label>
        <input
          type="text"
          value={teamName}
          onChange={(e) => onTeamNameChange(e.target.value)}
          className="w-full rounded-md border border-gray-300 px-3 py-2 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
          placeholder="Enter team name"
        />
      </div>

      <div className="mb-4">
        <div className="mb-3 flex items-center justify-between">
          <h4 className="text-lg font-medium text-gray-800 dark:text-slate-200">
            Players
          </h4>
          <button
            onClick={addPlayer}
            className="flex items-center rounded-md bg-blue-500 px-3 py-1 text-sm text-white hover:bg-blue-600"
          >
            <Plus className="mr-1 h-4 w-4" />
            Add Player
          </button>
        </div>

        {players.length === 0 ? (
          <p className="py-4 text-center text-gray-500 dark:text-slate-400">
            No players added yet. Click "Add Player" to start building your
            team.
          </p>
        ) : (
          <div className="max-h-96 space-y-3 overflow-y-auto">
            {players.map((player, index) => (
              <div
                key={player.id}
                className={`flex items-center space-x-3 rounded-lg border p-3 ${
                  player.isOnField
                    ? 'border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950/40'
                    : 'border-gray-200 bg-gray-50 dark:border-slate-700 dark:bg-slate-950'
                }`}
              >
                <div className="flex-shrink-0">
                  <span className="text-sm font-medium text-gray-600 dark:text-slate-400">
                    {index + 1}.
                  </span>
                </div>

                <div className="w-20">
                  <input
                    type="number"
                    value={player.jersey}
                    onChange={(e) => {
                      const jersey = parseInt(e.target.value) || 1;
                      updatePlayer(player.id, 'jersey', jersey);
                    }}
                    min="1"
                    max="99"
                    className={`w-full rounded border px-2 py-1 text-center focus:outline-none focus:ring-1 ${
                      isJerseyTaken(player.jersey, player.id)
                        ? 'border-red-300 bg-red-50 focus:ring-red-500 dark:border-red-700 dark:bg-red-950/40'
                        : 'border-gray-300 focus:ring-blue-500 dark:border-slate-600'
                    }`}
                    placeholder="#"
                  />
                  {isJerseyTaken(player.jersey, player.id) && (
                    <p className="mt-1 text-xs text-red-500 dark:text-red-400">
                      Number taken
                    </p>
                  )}
                </div>

                <div className="flex-grow">
                  <input
                    type="text"
                    value={player.name}
                    onChange={(e) =>
                      updatePlayer(player.id, 'name', e.target.value)
                    }
                    className="w-full rounded border border-gray-300 px-3 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-slate-600"
                    placeholder="Player name"
                  />
                </div>

                <div className="w-32">
                  <select
                    value={player.position}
                    onChange={(e) =>
                      updatePlayer(player.id, 'position', e.target.value)
                    }
                    className="w-full rounded border border-gray-300 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-slate-600"
                  >
                    {positions.map((position) => (
                      <option key={position} value={position}>
                        {position}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex-shrink-0">
                  <label className="flex items-center text-sm">
                    <input
                      type="checkbox"
                      checked={player.isOnField}
                      onChange={(e) =>
                        updatePlayer(player.id, 'isOnField', e.target.checked)
                      }
                      className="mr-2"
                    />
                    Starting
                  </label>
                </div>

                <button
                  onClick={() => removePlayer(player.id)}
                  className="flex-shrink-0 p-1 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                  title="Remove player"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 text-sm text-gray-600 dark:text-slate-400">
          <div className="flex justify-between">
            <span>
              Players on field: {players.filter((p) => p.isOnField).length}
            </span>
            <span>Total players: {players.length}</span>
          </div>
          {players.filter((p) => p.isOnField).length > 11 && (
            <p className="mt-1 text-xs text-red-500 dark:text-red-400">
              Warning: More than 11 players marked as starting
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
