import { useSyncExternalStore } from 'react';

import type { FilmStep } from '../film-operations';
import { ProgressBar } from '../parts';

import { layOut } from './graph-layout';
import { STEP_LOOKS } from './states';

const CARD = { width: 132, height: 84 };
const GAP = { x: 22, y: 16 };
const NARROW = '(max-width: 767px)';

interface Props {
  steps: FilmStep[];
  openId?: string;
  onOpen: (stepId: string) => void;
}

/** The steps of a run as a drawing, or on a phone as a list. */
export function RunGraph({ steps, ...props }: Props) {
  const isNarrow = useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(NARROW);
      query.addEventListener('change', listener);
      return () => query.removeEventListener('change', listener);
    },
    () => window.matchMedia(NARROW).matches,
  );
  return isNarrow ? (
    <ol className="space-y-2">
      {steps.map((step) => (
        <li key={step.stepId}>
          <StepCard step={step} {...props} />
        </li>
      ))}
    </ol>
  ) : (
    <Drawing steps={steps} {...props} />
  );
}

function Drawing({ steps, ...props }: Props) {
  const { columns, lines } = layOut(steps);
  const at = placesOf(steps, columns);
  const rows = Math.max(0, ...[...at.values()].map(({ y }) => y + CARD.height));
  const width = columns.length * (CARD.width + GAP.x) - GAP.x;

  return (
    <div className="overflow-x-auto pb-2">
      <div className="relative" style={{ width, height: rows }}>
        <svg
          data-testid="step-lines"
          aria-hidden
          className="absolute inset-0 text-gray-400"
          width={width}
          height={rows}
        >
          {lines.map(([from, to]) => {
            const start = at.get(from);
            const end = at.get(to);
            if (!start || !end) return null;
            const middle = CARD.height / 2;
            return (
              <path
                key={`${from} ${to}`}
                d={`M${start.x + CARD.width} ${start.y + middle}H${end.x - GAP.x / 2}V${end.y + middle}H${end.x}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
              />
            );
          })}
        </svg>
        {steps.map((step) => {
          const place = at.get(step.stepId);
          return (
            <div
              key={step.stepId}
              className="absolute"
              style={{ left: place?.x, top: place?.y, ...CARD }}
            >
              <StepCard step={step} {...props} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Where each step goes: beside the first that it needs, if there is room. */
function placesOf(steps: FilmStep[], columns: string[][]) {
  const at = new Map<string, { x: number; y: number }>();
  columns.forEach((column, i) => {
    let free = 0;
    for (const id of column) {
      const needs = steps.find(({ stepId }) => stepId === id)?.needs ?? [];
      const beside = needs.map((need) => at.get(need)?.y ?? 0);
      const y = Math.max(free, beside.length ? Math.min(...beside) : 0);
      at.set(id, { x: i * (CARD.width + GAP.x), y });
      free = y + CARD.height + GAP.y;
    }
  });
  return at;
}

function StepCard({
  step: { stepId, label, state, progress, warnings },
  openId,
  onOpen,
}: Omit<Props, 'steps'> & { step: FilmStep }) {
  const { sign, word, color } = STEP_LOOKS[state];
  const isOpen = stepId === openId;
  const percent =
    state === 'RUNNING' && progress?.total
      ? Math.min(100, Math.floor((100 * progress.done) / progress.total))
      : null;
  return (
    <div
      className={`flex h-full flex-col overflow-hidden rounded-md border-2 ${color} ${
        isOpen ? 'ring-2 ring-blue-500 ring-offset-1' : ''
      }`}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => onOpen(stepId)}
        className="min-h-0 flex-1 px-2 py-1 text-left text-xs text-gray-700"
      >
        <span className="line-clamp-2 text-sm font-medium leading-tight text-gray-900">
          {label}
        </span>{' '}
        <span data-testid="step-sign" aria-hidden>
          {sign}
        </span>{' '}
        {word}
        {percent !== null && ` ${percent}%`}
        {state === 'RUNNING' && percent === null && progress?.note && (
          <span className="block truncate">{progress.note}</span>
        )}
        {warnings.length > 0 && (
          <span className="text-amber-700">
            {' '}
            ⚠ {warnings.length}
            <span className="sr-only"> warnings</span>
          </span>
        )}
      </button>
      {percent !== null && <ProgressBar percent={percent} label={label} />}
    </div>
  );
}
