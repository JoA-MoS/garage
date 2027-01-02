import { useState } from 'react';
import { Plus, Home, Users } from 'lucide-react';

import { Team } from '../../services/teams-graphql.service';
// import { SelectedTeams } from '../smart/game-setup-wizard.smart';

interface TeamSelectionStepProps {
  // selectedTeams: SelectedTeams;
  managedTeams: Team[];
  isLoading: boolean;
  onSelectManagedTeam: (team: Team, side: 'home' | 'away') => void;
  onCreateOpponentTeam: (teamName: string, shortName?: string) => Promise<void>;
}

export const TeamSelectionStep = ({
  // selectedTeams,
  managedTeams,
  isLoading,
  onSelectManagedTeam,
  onCreateOpponentTeam,
}: TeamSelectionStepProps) => {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamShortName, setNewTeamShortName] = useState('');
  const [creatingTeam, setCreatingTeam] = useState(false);

  const handleCreateTeam = async () => {
    if (!newTeamName.trim()) return;

    setCreatingTeam(true);
    try {
      await onCreateOpponentTeam(newTeamName, newTeamShortName || undefined);
      setNewTeamName('');
      setNewTeamShortName('');
      setShowCreateForm(false);
    } catch (error) {
      console.error('Failed to create team:', error);
    } finally {
      setCreatingTeam(false);
    }
  };

  const TeamCard = ({ team, side }: { team: Team; side: 'home' | 'away' }) => (
    <button
      onClick={() => onSelectManagedTeam(team, side)}
      className="
        /* Mobile touch-friendly sizing */ /* Hover
        and selected

        states */ /* Active/pressed state
        for

        mobile */ min-h-[80px] w-full rounded-lg border-2
        border-gray-200 p-4 text-left transition-all
        duration-200 hover:border-blue-300 hover:bg-blue-50 focus:outline-none

        focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 active:scale-95 dark:border-slate-700 dark:hover:border-blue-700
        dark:hover:bg-blue-900/40
      "
    >
      <div className="flex items-center space-x-3">
        <div
          className="
            /* Desktop enhancement */ flex h-10 w-10 items-center

            justify-center rounded-full font-bold text-white
            lg:h-12 lg:w-12
          "
          style={{ backgroundColor: team.homePrimaryColor || '#3B82F6' }}
        >
          {team.shortName || team.name.charAt(0)}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-medium text-gray-900 dark:text-slate-100">
            {team.name}
          </h3>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            {team.isManaged ? 'Your Team' : 'External Team'}
          </p>
        </div>
      </div>
    </button>
  );

  const SelectedTeamDisplay = ({
    team,
    side,
  }: {
    team: Team | null;
    side: 'home' | 'away';
  }) => (
    <div
      className="
      /* Selected state styling */ rounded-lg

      border-2 border-dashed border-gray-300 p-4 data-[selected=true]:border-solid
      data-[selected=true]:border-blue-500 data-[selected=true]:bg-blue-50 dark:border-slate-600
    "
      data-selected={!!team}
    >
      {team ? (
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2">
            {side === 'home' ? (
              <Home className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            ) : (
              <Users className="h-5 w-5 text-gray-600 dark:text-slate-400" />
            )}
            <span className="text-sm font-medium text-gray-700 dark:text-slate-300">
              {side === 'home' ? 'Home Team' : 'Away Team'}
            </span>
          </div>
          <div
            className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-white"
            style={{ backgroundColor: team.homePrimaryColor || '#3B82F6' }}
          >
            {team.shortName || team.name.charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-gray-900 dark:text-slate-100">
              {team.name}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-center space-x-2 text-gray-400 dark:text-slate-500">
          {side === 'home' ? (
            <Home className="h-5 w-5" />
          ) : (
            <Users className="h-5 w-5" />
          )}
          <span>Select {side === 'home' ? 'home' : 'away'} team</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Selected teams display */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-100">
          Selected Teams
        </h2>
        <div className="space-y-3">
          {/* <SelectedTeamDisplay team={selectedTeams.homeTeam} side="home" />
          <SelectedTeamDisplay team={selectedTeams.awayTeam} side="away" /> */}
        </div>
      </div>

      {/* Home team selection */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-100">
          Select Your Team (Home)
        </h2>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-blue-600"></div>
          </div>
        ) : (
          <div
            className="
            /* Mobile:

            single column */ /* Tablet
            and

            up: multiple columns */ grid grid-cols-1 gap-3
            sm:grid-cols-2 lg:grid-cols-3
          "
          >
            {managedTeams.map((team) => (
              <TeamCard key={team.id} team={team} side="home" />
            ))}
          </div>
        )}
      </div>

      {/* Away team selection */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-100">
          Select Opponent (Away)
        </h2>

        {/* Create new opponent team */}
        <div className="space-y-3">
          {!showCreateForm ? (
            <button
              onClick={() => setShowCreateForm(true)}
              className="
                /* Touch-friendly sizing */ /* Focus styles
                */ min-h-[80px] w-full rounded-lg border-2 border-dashed
                border-gray-300 p-4

                text-gray-600 transition-colors duration-200 hover:border-blue-300
                hover:text-blue-600

                focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2
                dark:border-slate-600 dark:text-slate-400 dark:hover:border-blue-700 dark:hover:text-blue-400
              "
            >
              <div className="flex items-center justify-center space-x-2">
                <Plus className="h-5 w-5" />
                <span className="font-medium">Create New Opponent Team</span>
              </div>
            </button>
          ) : (
            <div className="space-y-4 rounded-lg border-2 border-blue-300 bg-blue-50 p-4 dark:border-blue-700 dark:bg-blue-950/40">
              <h3 className="font-medium text-gray-900 dark:text-slate-100">
                Create Opponent Team
              </h3>
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="teamName"
                    className="mb-1 block text-sm font-medium text-gray-700 dark:text-slate-300"
                  >
                    Team Name *
                  </label>
                  <input
                    id="teamName"
                    type="text"
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    placeholder="Enter opponent team name"
                    className="
                      /* Touch-friendly sizing */ min-h-[44px] w-full rounded-md
                      border border-gray-300 px-3 py-2

                      focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500
                      dark:border-slate-600
                    "
                  />
                </div>
                <div>
                  <label
                    htmlFor="teamShortName"
                    className="mb-1 block text-sm font-medium text-gray-700 dark:text-slate-300"
                  >
                    Short Name (optional)
                  </label>
                  <input
                    id="teamShortName"
                    type="text"
                    value={newTeamShortName}
                    onChange={(e) => setNewTeamShortName(e.target.value)}
                    placeholder="e.g., ABC"
                    maxLength={3}
                    className="
                      /* Touch-friendly sizing */ min-h-[44px] w-full rounded-md
                      border border-gray-300 px-3 py-2

                      focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500
                      dark:border-slate-600
                    "
                  />
                </div>
              </div>
              <div className="flex space-x-3">
                <button
                  onClick={handleCreateTeam}
                  disabled={!newTeamName.trim() || creatingTeam}
                  className="
                    /* Touch-friendly sizing */ /* Hover states
                    */ min-h-[44px]

                    flex-1 rounded-md bg-blue-600 px-4
                    py-2

                    font-medium text-white transition-colors hover:bg-blue-700
                    disabled:cursor-not-allowed disabled:opacity-50
                  "
                >
                  {creatingTeam ? 'Creating...' : 'Create Team'}
                </button>
                <button
                  onClick={() => {
                    setShowCreateForm(false);
                    setNewTeamName('');
                    setNewTeamShortName('');
                  }}
                  className="
                    /* Touch-friendly sizing */ min-h-[44px] rounded-md border border-gray-300
                    px-4 py-2 text-gray-700

                    transition-colors hover:bg-gray-50 dark:border-slate-600 dark:text-slate-300
                    dark:hover:bg-slate-800
                  "
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
