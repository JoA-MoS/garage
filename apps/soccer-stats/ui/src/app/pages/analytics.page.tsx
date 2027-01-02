/**
 * Analytics and advanced statistics page
 */
export const AnalyticsPage = () => {
  return (
    <div className="rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-slate-100">
          Analytics
        </h1>
        <p className="mt-2 text-gray-600 dark:text-slate-400">
          Advanced statistics, trends, and performance insights
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-lg bg-blue-50 p-6 text-center dark:bg-blue-950/40">
          <div className="mb-3 text-3xl">📈</div>
          <h3 className="mb-2 font-semibold text-blue-900 dark:text-blue-100">
            Performance Trends
          </h3>
          <p className="text-sm text-blue-700 dark:text-blue-300">
            Track team and player performance over time
          </p>
        </div>

        <div className="rounded-lg bg-green-50 p-6 text-center dark:bg-green-950/40">
          <div className="mb-3 text-3xl">⚽</div>
          <h3 className="mb-2 font-semibold text-green-900 dark:text-green-100">
            Goal Analytics
          </h3>
          <p className="text-sm text-green-700 dark:text-green-300">
            Analyze scoring patterns and efficiency
          </p>
        </div>

        <div className="rounded-lg bg-purple-50 p-6 text-center dark:bg-purple-950/40">
          <div className="mb-3 text-3xl">🎯</div>
          <h3 className="mb-2 font-semibold text-purple-900 dark:text-purple-100">
            Position Analysis
          </h3>
          <p className="text-sm text-purple-700 dark:text-purple-300">
            Performance breakdown by field position
          </p>
        </div>
      </div>

      <div className="mt-8 py-8 text-center">
        <h2 className="mb-2 text-xl font-semibold text-gray-900 dark:text-slate-100">
          Coming Soon
        </h2>
        <p className="text-gray-600 dark:text-slate-400">
          Advanced analytics features are in development
        </p>
      </div>
    </div>
  );
};
