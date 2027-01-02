import { useState } from 'react';
import { X } from 'lucide-react';

interface OpponentGoalModalProps {
  isOpen: boolean;
  teamName: string;
  onClose: () => void;
  onRecordGoal: (scorerJersey: number, assistJersey?: number) => void;
}

export const OpponentGoalModal = ({
  isOpen,
  teamName,
  onClose,
  onRecordGoal,
}: OpponentGoalModalProps) => {
  const [scorerJersey, setScorerJersey] = useState<string>('');
  const [assistJersey, setAssistJersey] = useState<string>('');
  const [error, setError] = useState<string>('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const scorerNum = parseInt(scorerJersey);
    const assistNum = assistJersey ? parseInt(assistJersey) : undefined;

    if (!scorerNum || scorerNum < 1 || scorerNum > 99) {
      setError('Please enter a valid jersey number (1-99) for the scorer');
      return;
    }

    if (assistJersey && (!assistNum || assistNum < 1 || assistNum > 99)) {
      setError(
        'Please enter a valid jersey number (1-99) for the assist, or leave blank',
      );
      return;
    }

    if (assistNum && assistNum === scorerNum) {
      setError('Scorer and assist player cannot be the same');
      return;
    }

    onRecordGoal(scorerNum, assistNum);
    setScorerJersey('');
    setAssistJersey('');
    setError('');
    onClose();
  };

  const handleClose = () => {
    setScorerJersey('');
    setAssistJersey('');
    setError('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
      <div className="mx-4 w-full max-w-md rounded-lg bg-white p-6 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-gray-800 dark:text-slate-200">
            {teamName} Goal
          </h2>
          <button
            onClick={handleClose}
            className="text-gray-500 hover:text-gray-700 dark:text-slate-400 dark:hover:text-slate-300"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="mb-2 rounded bg-red-100 p-2 text-sm text-red-700 dark:bg-red-900/40 dark:text-red-300">
              {error}
            </div>
          )}
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-slate-300">
              Scorer Jersey Number *
            </label>
            <input
              type="number"
              min="1"
              max="99"
              value={scorerJersey}
              onChange={(e) => setScorerJersey(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
              placeholder="Enter jersey number (1-99)"
              required
              autoFocus
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-slate-300">
              Assist Jersey Number (Optional)
            </label>
            <input
              type="number"
              min="1"
              max="99"
              value={assistJersey}
              onChange={(e) => setAssistJersey(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-600"
              placeholder="Enter jersey number or leave blank"
            />
          </div>

          <div className="rounded-md bg-blue-50 p-3 text-sm text-gray-600 dark:bg-blue-950/40 dark:text-slate-400">
            <p>
              <strong>Quick Entry:</strong> Just enter the jersey numbers you
              can see. Player names are not required for opponent tracking.
            </p>
          </div>

          <div className="flex space-x-3">
            <button
              type="button"
              onClick={handleClose}
              className="flex-1 rounded-md border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
            >
              Record Goal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
