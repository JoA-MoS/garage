import { Player } from '../types';

interface GoalModalProps {
  goalTeam: 'home' | 'away';
  homeTeamName: string;
  awayTeamName: string;
  availablePlayers: Player[];
  selectedScorer: string;
  selectedAssist: string;
  setSelectedScorer: (value: string) => void;
  setSelectedAssist: (value: string) => void;
  onClose: () => void;
  onRecordGoal: (scorerId: number, assistId: number | null) => void;
}

export const GoalModal = ({
  goalTeam,
  homeTeamName,
  awayTeamName,
  availablePlayers,
  selectedScorer,
  selectedAssist,
  setSelectedScorer,
  setSelectedAssist,
  onClose,
  onRecordGoal,
}: GoalModalProps) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
      <div className="mx-4 w-full max-w-md rounded-lg bg-white p-6 dark:bg-slate-900">
        <h3 className="mb-4 text-lg font-semibold">
          Record Goal for {goalTeam === 'home' ? homeTeamName : awayTeamName}
        </h3>

        <div className="space-y-4">
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-slate-300">
              Who scored? *
            </label>
            <select
              value={selectedScorer}
              onChange={(e) => setSelectedScorer(e.target.value)}
              className="w-full rounded-lg border border-gray-300 p-2 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
            >
              <option value="">Select player...</option>
              {availablePlayers.map((player) => (
                <option key={player.id} value={player.id}>
                  #{player.jersey} {player.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-slate-300">
              Who assisted? (optional)
            </label>
            <select
              value={selectedAssist}
              onChange={(e) => setSelectedAssist(e.target.value)}
              className="w-full rounded-lg border border-gray-300 p-2 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
            >
              <option value="">No assist / Select player...</option>
              {availablePlayers
                .filter((p) => p.id !== parseInt(selectedScorer))
                .map((player) => (
                  <option key={player.id} value={player.id}>
                    #{player.jersey} {player.name}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="mt-6 flex space-x-3">
          <button
            onClick={onClose}
            className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-gray-600 hover:bg-gray-50 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            onClick={() =>
              onRecordGoal(
                parseInt(selectedScorer),
                selectedAssist ? parseInt(selectedAssist) : null,
              )
            }
            disabled={!selectedScorer}
            className="flex-1 rounded-lg bg-blue-500 px-4 py-2 text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:bg-gray-300 dark:disabled:bg-slate-600"
          >
            Record Goal
          </button>
        </div>
      </div>
    </div>
  );
};
