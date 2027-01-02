export interface TabNavigationProps {
  activeTab: string;
  homeTeamName: string;
  awayTeamName: string;
  onTabChange: (tab: string) => void;
}

export const TabNavigation = ({
  activeTab,
  homeTeamName,
  awayTeamName,
  onTabChange,
}: TabNavigationProps) => {
  return (
    <div className="mb-6 flex space-x-1 rounded-lg bg-gray-100 p-1 dark:bg-slate-800">
      <button
        onClick={() => onTabChange('home')}
        className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors duration-200 ${
          activeTab === 'home'
            ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-900 dark:text-blue-400'
            : 'text-gray-600 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200'
        }`}
      >
        {homeTeamName} Team
      </button>
      <button
        onClick={() => onTabChange('away')}
        className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors duration-200 ${
          activeTab === 'away'
            ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-900 dark:text-blue-400'
            : 'text-gray-600 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200'
        }`}
      >
        {awayTeamName} Team
      </button>
      <button
        onClick={() => onTabChange('roster')}
        className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors duration-200 ${
          activeTab === 'roster'
            ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-900 dark:text-blue-400'
            : 'text-gray-600 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200'
        }`}
      >
        Roster
      </button>
      <button
        onClick={() => onTabChange('history')}
        className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors duration-200 ${
          activeTab === 'history'
            ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-900 dark:text-blue-400'
            : 'text-gray-600 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200'
        }`}
      >
        History
      </button>
      <button
        onClick={() => onTabChange('stats')}
        className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors duration-200 ${
          activeTab === 'stats'
            ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-900 dark:text-blue-400'
            : 'text-gray-600 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200'
        }`}
      >
        Statistics
      </button>
    </div>
  );
};
