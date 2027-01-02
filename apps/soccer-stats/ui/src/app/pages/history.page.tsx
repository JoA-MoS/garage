import { HistoryTabSmart } from '../components/smart/history-tab.smart';

/**
 * Game history page
 */
export const HistoryPage = () => {
  return (
    <div className="rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-slate-100">
          Game History
        </h1>
        <p className="mt-2 text-gray-600 dark:text-slate-400">
          View and analyze past games
        </p>
      </div>

      <HistoryTabSmart />
    </div>
  );
};
