import { SubstitutionsTabSmart } from '../smart/substitutions-tab.smart';
import { useGameContext } from '../../context/game.context';

/**
 * Substitutions management view
 */
export const SubstitutionsView = () => {
  const { gameData, gameActions } = useGameContext();

  const { homeTeam, awayTeam, gameTime, activeTab } = gameData;
  const { substitutePlayer, setActiveTab } = gameActions;

  // Default to home team if no active tab is set
  const currentTeam = activeTab === 'away' ? awayTeam : homeTeam;

  return (
    <div className="space-y-6">
      {/* Team Selector */}
      <div className="flex space-x-1 rounded-lg bg-gray-100 p-1 dark:bg-slate-800">
        <button
          onClick={() => setActiveTab('home')}
          className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors duration-200 ${
            activeTab !== 'away'
              ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-900 dark:text-blue-400'
              : 'text-gray-600 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          Home Team
        </button>
        <button
          onClick={() => setActiveTab('away')}
          className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors duration-200 ${
            activeTab === 'away'
              ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-900 dark:text-blue-400'
              : 'text-gray-600 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          Away Team
        </button>
      </div>

      {/* Substitutions Interface */}
      <SubstitutionsTabSmart
        team={currentTeam}
        gameTime={gameTime}
        onSubstitute={substitutePlayer}
      />
    </div>
  );
};
