import { useMutation } from '@apollo/client/react';
import { useId } from 'react';
import type { ReactNode } from 'react';

import { filmMessage } from '../film-errors';
import { FilmPageQuery, RerunFrom } from '../film-operations';
import type { FilmRun, FilmStep } from '../film-operations';
import { formatDuration } from '../format';
import { Button, Problem } from '../parts';
import { Picture } from '../picture';

import { STEP_LOOKS } from './states';
import { timeLeft } from './time-left';
import { hasEnded } from './use-run';

/** All about one step. `children`: its question, or a way to change its answer. */
export function StepPanel({
  run,
  step,
  children,
}: {
  run: FilmRun;
  step: FilmStep;
  children?: ReactNode;
}) {
  const titleId = useId();
  const { state, progress, duration } = step;
  const left = timeLeft(step);
  return (
    <section
      aria-labelledby={titleId}
      className="space-y-3 border-t border-gray-200 pt-4 dark:border-slate-700"
    >
      <header>
        <h3
          id={titleId}
          className="text-lg font-semibold text-gray-900 dark:text-slate-100"
        >
          {step.label}
        </h3>
        <p className="text-gray-700 dark:text-slate-300">{step.description}</p>
        <p className="text-sm text-gray-600 dark:text-slate-400">
          {STEP_LOOKS[state].word}
          {state === 'RUNNING' && progress?.note && ` · ${progress.note}`}
          {left && ` · ${left}`}
          {state === 'DONE' &&
            typeof duration === 'number' &&
            ` · took ${formatDuration(duration)}`}
        </p>
      </header>
      {step.warnings.map((warning, i) => (
        <p
          key={i}
          className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
          {warning}
        </p>
      ))}
      {step.error && <Problem>{step.error}</Problem>}
      {state === 'FAILED' && hasEnded(run) && (
        <TryAgain runId={run.id} stepId={step.stepId} />
      )}
      {children}
      {step.pictures.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {step.pictures.map((link, i) => (
            <Picture
              key={i}
              owner={run.id}
              link={link}
              name={`${step.label}, picture ${i + 1}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function TryAgain({ runId, stepId }: { runId: string; stepId: string }) {
  const [rerun, { loading, error }] = useMutation(RerunFrom, {
    variables: { runId, stepId },
    refetchQueries: [FilmPageQuery],
  });
  return (
    <div className="space-y-3">
      {error && <Problem>{filmMessage(error)}</Problem>}
      <Button
        look="main"
        disabled={loading}
        onClick={() => void rerun().catch(() => undefined) /* shown above */}
      >
        Try again
      </Button>
    </div>
  );
}
