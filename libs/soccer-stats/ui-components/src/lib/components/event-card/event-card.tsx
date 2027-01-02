import { memo, useState } from 'react';

export type EventType =
  | 'goal'
  | 'substitution'
  | 'position_swap'
  | 'starter_entry'
  | 'formation_change'
  | 'game_start'
  | 'period_start'
  | 'period_end'
  | 'game_end';

/** Child event for period events (SUB_IN for period_start, SUB_OUT for period_end) */
export interface ChildEventData {
  id: string;
  playerName: string;
  position?: string | null;
}

export interface EventCardProps {
  id: string;
  eventType: EventType;
  /** Total seconds within the period */
  periodSecond: number;
  teamName: string;
  teamColor: string;
  // Goal-specific
  scorerName?: string | null;
  assisterName?: string | null;
  // Substitution-specific
  playerInName?: string | null;
  playerOutName?: string | null;
  // Position swap-specific
  player1Name?: string | null;
  player1Position?: string | null;
  player2Name?: string | null;
  player2Position?: string | null;
  // Formation change-specific
  newFormation?: string | null;
  // Timing event-specific
  period?: string | null;
  /** Child events for period_start/period_end (players entering/exiting) */
  childEvents?: ChildEventData[];
  // Actions
  onDeleteClick?: (id: string, eventType: EventType) => void;
  onEdit?: () => void;
  isDeleting?: boolean;
  isCheckingDependents?: boolean;
  // Real-time sync highlighting
  isHighlighted?: boolean;
}

export const EventCard = memo(function EventCard({
  id,
  eventType,
  periodSecond,
  teamName,
  teamColor,
  scorerName,
  assisterName,
  playerInName,
  playerOutName,
  player1Name,
  player1Position,
  player2Name,
  player2Position,
  newFormation,
  period,
  childEvents,
  onDeleteClick,
  onEdit,
  isDeleting = false,
  isCheckingDependents = false,
  isHighlighted = false,
}: EventCardProps) {
  // State for expanding/collapsing child events (period events only)
  const [isExpanded, setIsExpanded] = useState(false);
  const hasChildren = childEvents && childEvents.length > 0;
  const periodMinute = Math.floor(periodSecond / 60);
  const secondWithinMinute = periodSecond % 60;
  const formattedTime = `${String(periodMinute).padStart(2, '0')}:${String(
    secondWithinMinute,
  ).padStart(2, '0')}`;

  const renderIcon = () => {
    switch (eventType) {
      case 'goal':
        return (
          <div
            className="flex h-10 w-10 items-center justify-center rounded-full"
            style={{ backgroundColor: teamColor }}
          >
            <span role="img" aria-label="Goal" className="text-xl">
              🥅
            </span>
          </div>
        );
      case 'substitution':
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-slate-800">
            <svg
              className="h-5 w-5 text-gray-600 dark:text-slate-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
              />
            </svg>
          </div>
        );
      case 'position_swap':
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-purple-100 dark:bg-purple-900/40">
            <svg
              className="h-5 w-5 text-purple-600 dark:text-purple-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4"
              />
            </svg>
          </div>
        );
      case 'starter_entry':
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/40">
            <svg
              className="h-5 w-5 text-green-600 dark:text-green-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"
              />
            </svg>
          </div>
        );
      case 'formation_change':
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40">
            <svg
              className="h-5 w-5 text-amber-600 dark:text-amber-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z"
              />
            </svg>
          </div>
        );
      case 'game_start':
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/40">
            <svg
              className="h-5 w-5 text-green-600 dark:text-green-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
        );
      case 'period_start':
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-900/40">
            <svg
              className="h-5 w-5 text-blue-600 dark:text-blue-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
        );
      case 'period_end':
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-yellow-100 dark:bg-yellow-900/40">
            <svg
              className="h-5 w-5 text-yellow-600 dark:text-yellow-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
        );
      case 'game_end':
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/40">
            <svg
              className="h-5 w-5 text-red-600 dark:text-red-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 10a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z"
              />
            </svg>
          </div>
        );
    }
  };

  const renderDetails = () => {
    switch (eventType) {
      case 'goal':
        return (
          <>
            <div className="font-semibold text-gray-900 dark:text-slate-100">
              Goal - {teamName}
            </div>
            <div className="text-sm text-gray-600 dark:text-slate-400">
              {scorerName}
              {assisterName && (
                <span className="text-gray-400 dark:text-slate-500">
                  {' '}
                  (assist: {assisterName})
                </span>
              )}
            </div>
          </>
        );
      case 'substitution':
        return (
          <>
            <div className="font-semibold text-gray-900 dark:text-slate-100">
              {/* A player can also go on or off alone */}
              {!playerInName
                ? 'Player off'
                : !playerOutName
                  ? 'Player on'
                  : 'Substitution'}{' '}
              - {teamName}
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-slate-400">
              {playerInName && (
                <span className="inline-flex items-center gap-1">
                  <svg
                    className="h-3 w-3 text-green-500 dark:text-green-400"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-8.707l-3-3a1 1 0 00-1.414 1.414L10.586 9H7a1 1 0 100 2h3.586l-1.293 1.293a1 1 0 101.414 1.414l3-3a1 1 0 000-1.414z"
                      clipRule="evenodd"
                    />
                  </svg>
                  {playerInName}
                </span>
              )}
              {playerInName && playerOutName && (
                <span className="text-gray-400 dark:text-slate-500">for</span>
              )}
              {playerOutName && (
                <span className="inline-flex items-center gap-1">
                  <svg
                    className="h-3 w-3 text-red-500 dark:text-red-400"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm.707-10.293a1 1 0 00-1.414-1.414l-3 3a1 1 0 000 1.414l3 3a1 1 0 001.414-1.414L9.414 11H13a1 1 0 100-2H9.414l1.293-1.293z"
                      clipRule="evenodd"
                    />
                  </svg>
                  {playerOutName}
                </span>
              )}
            </div>
          </>
        );
      case 'position_swap':
        return (
          <>
            <div className="font-semibold text-gray-900 dark:text-slate-100">
              Position Swap - {teamName}
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="font-medium">{player1Name}</span>
                {player1Position && (
                  <span className="text-purple-600 dark:text-purple-400">
                    → {player1Position}
                  </span>
                )}
              </span>
              <span className="text-gray-400 dark:text-slate-500">↔</span>
              <span className="inline-flex items-center gap-1">
                <span className="font-medium">{player2Name}</span>
                {player2Position && (
                  <span className="text-purple-600 dark:text-purple-400">
                    → {player2Position}
                  </span>
                )}
              </span>
            </div>
          </>
        );
      case 'starter_entry':
        return (
          <>
            <div className="font-semibold text-gray-900 dark:text-slate-100">
              Starter Entry - {teamName}
            </div>
            <div className="text-sm text-gray-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400">
                <svg
                  className="h-3 w-3"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path
                    fillRule="evenodd"
                    d="M5.293 9.707a1 1 0 010-1.414l4-4a1 1 0 011.414 0l4 4a1 1 0 01-1.414 1.414L11 7.414V15a1 1 0 11-2 0V7.414L6.707 9.707a1 1 0 01-1.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                {playerInName}
              </span>
            </div>
          </>
        );
      case 'formation_change':
        return (
          <>
            <div className="font-semibold text-gray-900 dark:text-slate-100">
              Formation Change - {teamName}
            </div>
            <div className="text-sm text-gray-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <svg
                  className="h-3 w-3"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-11a1 1 0 10-2 0v3.586L7.707 9.293a1 1 0 00-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 10.586V7z"
                    clipRule="evenodd"
                  />
                </svg>
                {newFormation || 'Formation updated'}
              </span>
            </div>
          </>
        );
      case 'game_start':
        return (
          <>
            <div className="font-semibold text-gray-900 dark:text-slate-100">
              Kickoff
            </div>
            <div className="text-sm text-green-600 dark:text-green-400">
              Game started
            </div>
          </>
        );
      case 'period_start': {
        const periodLabel =
          period === '1'
            ? 'First Half'
            : period === '2'
              ? 'Second Half'
              : period === '3'
                ? 'Third Period'
                : period === '4'
                  ? 'Fourth Period'
                  : `Period ${period}`;
        return (
          <>
            <div className="font-semibold text-gray-900 dark:text-slate-100">
              {periodLabel}
            </div>
            <div className="text-sm text-blue-600 dark:text-blue-400">
              {period === '1' ? 'Game started' : 'Period started'}
            </div>
          </>
        );
      }
      case 'period_end': {
        const endLabel =
          period === '1'
            ? 'Halftime'
            : period === '2'
              ? 'End of Second Half'
              : `End of Period ${period}`;
        return (
          <>
            <div className="font-semibold text-gray-900 dark:text-slate-100">
              {endLabel}
            </div>
            <div className="text-sm text-yellow-600 dark:text-yellow-400">
              Period ended
            </div>
          </>
        );
      }
      case 'game_end':
        return (
          <>
            <div className="font-semibold text-gray-900 dark:text-slate-100">
              Full Time
            </div>
            <div className="text-sm text-red-600 dark:text-red-400">
              Game ended
            </div>
          </>
        );
    }
  };

  const renderActions = () => {
    return (
      <div className="flex items-center gap-1">
        {/* Edit button - only for goals */}
        {eventType === 'goal' && onEdit && (
          <button
            onClick={onEdit}
            className="rounded-lg p-2 text-gray-400 transition-colors lg:hover:bg-blue-50 lg:hover:text-blue-500 dark:text-slate-500 dark:lg:hover:bg-blue-900/40 dark:lg:hover:text-blue-400"
            type="button"
            title="Edit goal"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
              />
            </svg>
          </button>
        )}
        {/* Delete button */}
        {onDeleteClick && (
          <button
            onClick={() => onDeleteClick(id, eventType)}
            disabled={isDeleting || isCheckingDependents}
            className="rounded-lg p-2 text-gray-400 transition-colors disabled:opacity-50 lg:hover:bg-red-50 lg:hover:text-red-500 dark:text-slate-500 dark:lg:hover:bg-red-900/40 dark:lg:hover:text-red-400"
            type="button"
            title={`Delete ${eventType.replace('_', ' ')}`}
          >
            {isCheckingDependents ? (
              <svg
                className="h-5 w-5 animate-spin"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
            ) : isDeleting ? (
              <svg
                className="h-5 w-5 animate-spin text-red-500 dark:text-red-400"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
            ) : (
              <svg
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
            )}
          </button>
        )}
      </div>
    );
  };

  const isPeriodEvent =
    eventType === 'period_start' ||
    eventType === 'period_end' ||
    eventType === 'game_end';

  return (
    <div
      className={`rounded-lg border border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-900 ${
        isHighlighted ? 'event-highlight' : ''
      }`}
    >
      {/* Main event row */}
      <div className="flex items-center gap-4 p-4">
        {/* Time */}
        <div className="w-16 font-mono text-lg font-semibold text-gray-700 dark:text-slate-300">
          {formattedTime}
        </div>

        {/* Icon */}
        {renderIcon()}

        {/* Details */}
        <div className="flex-1">{renderDetails()}</div>

        {/* Expand/collapse for period events with children */}
        {isPeriodEvent && hasChildren && (
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-gray-500 transition-colors hover:bg-gray-100 dark:text-slate-400 dark:hover:bg-slate-700"
            type="button"
          >
            <span>{childEvents.length} players</span>
            <svg
              className={`h-4 w-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 9l-7 7-7-7"
              />
            </svg>
          </button>
        )}

        {/* Actions */}
        {(onDeleteClick || onEdit) && renderActions()}
      </div>

      {/* Collapsible child events for period events */}
      {isPeriodEvent && hasChildren && isExpanded && (
        <div className="border-t border-gray-100 bg-gray-50 px-4 py-2 dark:border-slate-800 dark:bg-slate-950">
          <div className="ml-20 space-y-1">
            {childEvents.map((child) => (
              <div
                key={child.id}
                className="flex items-center gap-2 text-sm text-gray-600 dark:text-slate-400"
              >
                {eventType === 'period_start' ? (
                  <svg
                    className="h-3 w-3 text-green-500 dark:text-green-400"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-8.707l-3-3a1 1 0 00-1.414 1.414L10.586 9H7a1 1 0 100 2h3.586l-1.293 1.293a1 1 0 101.414 1.414l3-3a1 1 0 000-1.414z"
                      clipRule="evenodd"
                    />
                  </svg>
                ) : (
                  <svg
                    className="h-3 w-3 text-red-500 dark:text-red-400"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm.707-10.293a1 1 0 00-1.414-1.414l-3 3a1 1 0 000 1.414l3 3a1 1 0 001.414-1.414L9.414 11H13a1 1 0 100-2H9.414l1.293-1.293z"
                      clipRule="evenodd"
                    />
                  </svg>
                )}
                <span>{child.playerName}</span>
                {child.position && (
                  <span className="text-gray-400 dark:text-slate-500">
                    ({child.position})
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
