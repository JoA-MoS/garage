/**
 * About page with application information
 */
export const AboutPage = () => {
  return (
    <div className="rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-slate-100">
          About Soccer Stats Tracker
        </h1>
        <p className="mt-2 text-gray-600 dark:text-slate-400">
          Learn more about this application
        </p>
      </div>

      <div className="space-y-8">
        <div className="text-center">
          <div className="mb-4 text-6xl">⚽</div>
          <h2 className="mb-2 text-2xl font-semibold text-gray-900 dark:text-slate-100">
            Soccer Stats Tracker
          </h2>
          <p className="text-gray-600 dark:text-slate-400">Version 1.0.0</p>
        </div>

        <div className="prose max-w-none">
          <h3 className="mb-3 text-lg font-semibold text-gray-900 dark:text-slate-100">
            About This Application
          </h3>
          <p className="mb-4 text-gray-600 dark:text-slate-400">
            Soccer Stats Tracker is a comprehensive tool for tracking and
            analyzing soccer game statistics. Built with modern web
            technologies, it provides real-time game tracking, player
            statistics, and team performance analytics.
          </p>

          <h3 className="mb-3 text-lg font-semibold text-gray-900 dark:text-slate-100">
            Features
          </h3>
          <ul className="mb-4 list-inside list-disc space-y-1 text-gray-600 dark:text-slate-400">
            <li>Real-time game tracking with live statistics</li>
            <li>Player performance monitoring and statistics</li>
            <li>Team lineup management and formations</li>
            <li>Game history and performance trends</li>
            <li>Advanced analytics and reporting</li>
            <li>Export capabilities for data analysis</li>
          </ul>

          <h3 className="mb-3 text-lg font-semibold text-gray-900 dark:text-slate-100">
            Technology Stack
          </h3>
          <ul className="mb-4 list-inside list-disc space-y-1 text-gray-600 dark:text-slate-400">
            <li>React 18 with TypeScript</li>
            <li>React Router for navigation</li>
            <li>Tailwind CSS for styling</li>
            <li>Vite for build tooling</li>
            <li>Nx for monorepo management</li>
          </ul>

          <h3 className="mb-3 text-lg font-semibold text-gray-900 dark:text-slate-100">
            Support
          </h3>
          <p className="text-gray-600 dark:text-slate-400">
            For support, feature requests, or bug reports, please contact the
            development team.
          </p>
        </div>
      </div>
    </div>
  );
};
