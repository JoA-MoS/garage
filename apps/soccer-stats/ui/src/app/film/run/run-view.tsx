import { useMutation } from '@apollo/client/react';
import { useEffect, useRef, useState } from 'react';

import { filmMessage } from '../film-errors';
import { CancelRun } from '../film-operations';
import type { FilmRun, FilmStep } from '../film-operations';
import { formatDuration } from '../format';
import { Button, Problem } from '../parts';
import { canChange, ChangeAnswer } from '../questions/change-answer';
import { questionOf, StepQuestion } from '../questions/step-question';
import { StartProcessing } from '../upload/start-processing';

import { RunGraph } from './run-graph';
import { RUN_WORDS } from './states';
import { StepPanel } from './step-panel';
import { hasEnded, useRun } from './use-run';

/** The newest run of a video, live. */
export function RunView({
  runId,
  onDone,
}: {
  runId: string;
  /** It was seen to finish. */
  onDone?: () => void;
}) {
  const { run, isSilent, error } = useRun(runId);
  useFinish(run?.state, onDone);
  const [chosen, setChosen] = useState<string>();

  // The one that opened by itself stays until it is answered: another question
  // must not take its place, and what was filled in with it
  const [held, setHeld] = useState<string>();
  const allAsking = run?.steps.filter(({ state }) => state === 'NEEDS_INPUT');
  const asking =
    allAsking?.find(({ stepId }) => stepId === held) ?? allAsking?.[0];
  if (asking?.stepId !== held) setHeld(asking?.stepId);
  const open =
    run?.steps.find(({ stepId }) => stepId === chosen) ??
    asking ??
    run?.steps.find(questionOf);
  const question = open && questionOf(open);
  useTabTitle(asking ? 'Film needs you' : null);

  return (
    <section aria-label="Processing" className="space-y-4">
      {!run ? (
        error ? (
          <Problem>{filmMessage(error)}</Problem>
        ) : (
          <p className="text-gray-500 dark:text-slate-400">Loading…</p>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium text-gray-900 dark:text-slate-100">
              {headline(run)}
            </p>
            {!hasEnded(run) && <Cancel runId={run.id} />}
          </div>
          {isSilent && (
            <p
              role="status"
              className="text-sm text-amber-800 dark:text-amber-200"
            >
              Reconnecting… This is how it was last.
            </p>
          )}
          {run.waitingForWorker && !hasEnded(run) && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/40">
              <p>Waiting for the processing computer. Start it there with:</p>
              <code>pnpm nx serve soccer-stats-video-worker</code>
            </div>
          )}
          <RunGraph
            steps={run.steps}
            openId={open?.stepId}
            onOpen={(id) => setChosen(id === open?.stepId ? undefined : id)}
          />
          {open && (
            <StepPanel key={open.stepId} run={run} step={open}>
              {question ? (
                <StepQuestion key={question.id} run={run} question={question} />
              ) : (
                canChange(open) && <ChangeAnswer run={run} step={open} />
              )}
            </StepPanel>
          )}
          {/* The same run makes both, and reuses all that is there */}
          {run.state === 'DONE' &&
            (!run.steps.some(hasPreparedReplay) ? (
              <StartProcessing videoId={run.videoId} label="Prepare Replay" />
            ) : (
              !run.steps.some(hasDrawnPicture) && (
                <StartProcessing
                  videoId={run.videoId}
                  label="Make the missing pictures"
                />
              )
            ))}
          {hasEnded(run) &&
            run.state !== 'DONE' &&
            !run.steps.some(({ state }) => state === 'FAILED') && (
              <StartProcessing videoId={run.videoId} label="Process again" />
            )}
        </>
      )}
    </section>
  );
}

/**
 * Whether there is one that the worker drew to show the result. It reuses the
 * results of an older run, and only draws.
 */
const hasDrawnPicture = ({ stepId, pictures }: FilmStep): boolean =>
  pictures.some((link) => link.includes(`/${stepId}/pictures/`));

/** Film from before Replay was there has no such step. */
const hasPreparedReplay = ({ stepId, state }: FilmStep): boolean =>
  stepId === 'replay' && (state === 'DONE' || state === 'REUSED');

/** Calls `onDone` when the state changes to done, and not if it was so. */
function useFinish(state?: FilmRun['state'], onDone?: () => void): void {
  const before = useRef(state);
  useEffect(() => {
    if (before.current && before.current !== 'DONE' && state === 'DONE') {
      onDone?.();
    }
    before.current = state;
  }, [state, onDone]);
}

function headline({ state, startedAt, finishedAt }: FilmRun): string {
  const word = RUN_WORDS[state];
  if (!startedAt || state === 'QUEUED') return word;
  const end = finishedAt ? Date.parse(finishedAt) : Date.now();
  const took = formatDuration((end - Date.parse(startedAt)) / 1000);
  if (state === 'DONE') return `${word} · took ${took}`;
  return hasEnded({ state }) ? word : `${word} · ${took} so far`;
}

function Cancel({ runId }: { runId: string }) {
  const [isAsking, setIsAsking] = useState(false);
  const [cancel, { loading, error }] = useMutation(CancelRun, {
    variables: { id: runId },
  });
  if (!isAsking) {
    return <Button onClick={() => setIsAsking(true)}>Cancel</Button>;
  }
  return (
    <div className="space-y-2">
      <p className="text-sm">Stop it? The steps that are done stay.</p>
      {error && <Problem>{filmMessage(error)}</Problem>}
      <div className="flex gap-2">
        <Button
          look="danger"
          disabled={loading}
          onClick={() => void cancel().catch(() => undefined) /* shown above */}
        >
          Yes, cancel
        </Button>
        <Button onClick={() => setIsAsking(false)}>Let it run</Button>
      </div>
    </div>
  );
}

/** Before the title of the browser's tab, for who is elsewhere meanwhile. */
function useTabTitle(text: string | null): void {
  useEffect(() => {
    if (!text) return;
    const before = document.title;
    document.title = `${text} · ${before}`;
    return () => {
      document.title = before;
    };
  }, [text]);
}
