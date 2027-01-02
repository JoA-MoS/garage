import { AlertCircle } from 'lucide-react';

import { Player, SubstitutionRecommendation } from '../../types';
import { formatTime } from '../../utils';

interface SubstitutionsTabPresentationProps {
  substitutionRecommendations: SubstitutionRecommendation[];
  playersOnField: Player[];
  playersOnBench: Player[];
  onSubstitute: (playerOutId: number, playerInId: number) => void;
}

export const SubstitutionsTabPresentation = ({
  substitutionRecommendations,
  playersOnField,
  playersOnBench,
  onSubstitute,
}: SubstitutionsTabPresentationProps) => {
  return (
    <div className="space-y-6">
      {substitutionRecommendations.length > 0 && (
        <div>
          <h3 className="mb-4 flex items-center text-lg font-semibold">
            <AlertCircle className="mr-2 h-5 w-5 text-orange-500 dark:text-orange-400" />
            Smart Recommendations
          </h3>
          <div className="space-y-3">
            {substitutionRecommendations.map((rec, index) => (
              <div
                key={index}
                className="rounded-lg border border-orange-200 bg-orange-50 p-4 dark:border-orange-800 dark:bg-orange-950/40"
              >
                <div className="mb-2 flex items-start justify-between">
                  <div>
                    <p className="font-medium text-orange-800 dark:text-orange-200">
                      Sub: {rec.playerOut.name} → {rec.playerIn.name}
                    </p>
                    <p className="text-sm text-orange-600 dark:text-orange-400">
                      {rec.reason}
                    </p>
                  </div>
                  <button
                    onClick={() =>
                      onSubstitute(rec.playerOut.id, rec.playerIn.id)
                    }
                    className="rounded bg-orange-500 px-3 py-1 text-sm text-white hover:bg-orange-600"
                  >
                    Make Sub
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <h3 className="mb-4 text-lg font-semibold">Manual Substitutions</h3>
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-slate-700 dark:bg-slate-950">
          <p className="mb-4 text-gray-600 dark:text-slate-400">
            Select a player to substitute:
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <h4 className="mb-2 font-medium text-gray-800 dark:text-slate-200">
                Players on Field
              </h4>
              <div className="space-y-2">
                {playersOnField.map((player) => (
                  <div
                    key={player.id}
                    className="flex items-center justify-between rounded border border-gray-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <span className="text-sm">
                      #{player.jersey} {player.name}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-slate-400">
                      {formatTime(player.playTime)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="mb-2 font-medium text-gray-800 dark:text-slate-200">
                Players on Bench
              </h4>
              <div className="space-y-2">
                {playersOnBench.map((player) => (
                  <div
                    key={player.id}
                    className="flex items-center justify-between rounded border border-gray-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <span className="text-sm">
                      #{player.jersey} {player.name}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-slate-400">
                      {formatTime(player.playTime)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-4 text-center">
            <p className="text-sm text-gray-500 dark:text-slate-400">
              Click on players to select for substitution
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
