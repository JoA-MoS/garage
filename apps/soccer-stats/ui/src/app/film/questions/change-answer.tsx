import { useMutation, useQuery } from '@apollo/client/react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { codeOf, filmMessage } from '../film-errors';
import {
  AskAgain,
  FilmPageQuery,
  FilmVideoQuery,
  RerunFrom,
  SaveSettings,
} from '../film-operations';
import type { FilmRun, FilmStep } from '../film-operations';
import { formatClock } from '../format';
import { Button, Problem } from '../parts';
import { stepsAfter } from '../run/graph-layout';
import { hasEnded } from '../run/use-run';

import type { Field } from './field-form';
import { HalvesForm } from './halves-form';
import type { Halves } from './halves-form';
import { KITS } from './kits-form';

/** The sections of the settings that hold answers. */
interface Answers {
  field?: Field | null;
  groups?: { id: number; means: string | null }[];
  halves?: Partial<Halves>;
}

const CHANGEABLE = ['field', 'groups', 'halves'];

/** Whether a step has used an answer that can be another. */
export const canChange = ({ stepId, state }: FilmStep): boolean =>
  CHANGEABLE.includes(stepId) && ['DONE', 'REUSED'].includes(state);

// The page follows the newest run, and this is how it learns of it
const FOLLOW = {
  refetchQueries: [FilmPageQuery],
  awaitRefetchQueries: true,
};

/** What a step has used, and a way to change it. */
export function ChangeAnswer({ run, step }: { run: FilmRun; step: FilmStep }) {
  const [isOpen, setIsOpen] = useState(false);
  const { data, error, refetch } = useQuery(FilmVideoQuery, {
    variables: { id: run.videoId },
    fetchPolicy: 'network-only',
  });
  if (!data?.video) {
    return error ? <Problem>{filmMessage(error)}</Problem> : null;
  }

  const { version, document } = data.video.settings;
  const answers = document as Answers;
  const used = wordsFor(step, answers);
  const again = stepsAfter(run.steps, step.stepId).map(
    (id) => run.steps.find(({ stepId }) => stepId === id)?.label,
  );
  const close = () => setIsOpen(false);

  return (
    <div className="space-y-3">
      {used && <p>Used: {used}</p>}
      {!isOpen
        ? hasEnded(run) && (
            <Button onClick={() => setIsOpen(true)}>Change</Button>
          )
        : hasEnded(run) && (
            <>
              <p className="text-sm text-gray-700 dark:text-slate-300">
                {again.length
                  ? `This step runs again, and so do these: ${again.join(', ')}.`
                  : 'This step runs again.'}
              </p>
              {step.stepId === 'halves' ? (
                <ChangeHalves
                  run={run}
                  proposed={halvesOf(step, answers)}
                  film={data.video.film ?? null}
                  settings={{ version, document: document as object }}
                  onOutdated={async () => void (await refetch())}
                  onClose={close}
                />
              ) : (
                <AskMeAgain
                  runId={run.id}
                  stepId={step.stepId}
                  onClose={close}
                />
              )}
            </>
          )}
    </div>
  );
}

/** For what is easier to answer with the worker's picture. */
function AskMeAgain({
  runId,
  stepId,
  onClose,
}: {
  runId: string;
  stepId: string;
  onClose: () => void;
}) {
  const [askAgain, { loading, error }] = useMutation(AskAgain, {
    ...FOLLOW,
    variables: { runId, stepId },
  });
  return (
    <>
      {error && <Problem>{filmMessage(error)}</Problem>}
      <Buttons onClose={onClose}>
        <Button
          look="main"
          disabled={loading}
          onClick={() => void askAgain().catch(() => undefined) /* shown */}
        >
          Ask me again
        </Button>
      </Buttons>
    </>
  );
}

/** Saved directly, for a pipeline that is sure would not ask. */
function ChangeHalves({
  run,
  proposed,
  film,
  settings,
  onOutdated,
  onClose,
}: {
  run: FilmRun;
  proposed: Halves;
  film: string | null;
  settings: { version: number; document: object };
  onOutdated: () => Promise<void>;
  onClose: () => void;
}) {
  const [save] = useMutation(SaveSettings);
  const [rerun] = useMutation(RerunFrom, FOLLOW);
  const [isBusy, setIsBusy] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [error, setError] = useState<unknown>();

  const attempt = async (work: () => Promise<unknown>) => {
    setIsBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (error) {
      if (codeOf(error) === 'SETTINGS_CHANGED') {
        await onOutdated().catch(() => undefined);
      }
      setError(error);
    }
    setIsBusy(false);
  };
  const start = () => rerun({ variables: { runId: run.id, stepId: 'halves' } });
  const send = (halves: Halves) =>
    attempt(async () => {
      await save({
        variables: {
          videoId: run.videoId,
          document: { ...settings.document, halves },
          basedOn: settings.version,
        },
      });
      setIsSaved(true);
      await start();
    });

  const problem = error !== undefined && (
    <Problem>
      {isSaved && 'The change is saved, but processing did not begin. '}
      {filmMessage(error)}
    </Problem>
  );
  if (isSaved) {
    return (
      <>
        {problem}
        <Button
          look="main"
          disabled={isBusy}
          onClick={() => void attempt(start)}
        >
          {problem ? 'Try again' : 'Starting…'}
        </Button>
      </>
    );
  }
  return (
    <>
      <fieldset disabled={isBusy} className="min-w-0">
        <HalvesForm
          proposed={proposed}
          film={film}
          onFilmFailed={() => void onOutdated().catch(() => undefined)}
          onSend={(halves) => void send(halves)}
          sendLabel="Save and run again"
        />
      </fieldset>
      {problem}
      <Buttons onClose={onClose} />
    </>
  );
}

const Buttons = ({
  onClose,
  children,
}: {
  onClose: () => void;
  children?: ReactNode;
}) => (
  <div className="flex gap-2">
    {children}
    <Button onClick={onClose}>Keep it</Button>
  </div>
);

function wordsFor(step: FilmStep, answers: Answers): string | null {
  switch (step.stepId) {
    case 'field': {
      const { length_m, width_m, marks = {} } = answers.field ?? {};
      if (!length_m || !width_m) return null;
      return `${length_m} × ${width_m} m, ${Object.keys(marks).length} points`;
    }
    case 'groups':
      return kitsIn(answers.groups ?? []);
    case 'halves':
      return halvesIn(step, answers);
    default:
      return null;
  }
}

function kitsIn(groups: { id: number; means: string | null }[]): string | null {
  const parts = KITS.flatMap(({ means, words }) => {
    const ids = groups.filter((group) => group.means === means);
    if (!ids.length) return [];
    const list = ids.map(({ id }) => id).join(', ');
    return `${words}: ${ids.length > 1 ? 'groups' : 'group'} ${list}`;
  });
  return parts.join(' · ') || null;
}

/** As given, or else as the pipeline has found them. */
function halvesOf({ measurements }: FilmStep, { halves }: Answers): Halves {
  const found = (measurements ?? {}) as {
    halftime_s?: number;
    us_defends_left?: boolean | number;
  };
  const foundEnd =
    found.us_defends_left === undefined
      ? null
      : found.us_defends_left
        ? ('left' as const)
        : ('right' as const);
  const isGiven = halves?.one_half || typeof halves?.halftime_s === 'number';
  const halftime_s = isGiven
    ? (halves?.halftime_s ?? null)
    : (found.halftime_s ?? null);
  return {
    halftime_s,
    // The step is done, so without a half-time it has seen one half
    one_half: halftime_s === null && (isGiven || foundEnd !== null),
    us_defends_first: halves?.us_defends_first ?? foundEnd,
  };
}

function halvesIn(step: FilmStep, answers: Answers): string {
  const { halves } = answers;
  const isGiven = halves?.one_half || typeof halves?.halftime_s === 'number';
  const { halftime_s, one_half, us_defends_first } = halvesOf(step, answers);
  return [
    halftime_s !== null && formatClock(halftime_s),
    one_half && 'one half only',
    us_defends_first && `${us_defends_first} end first`,
    !isGiven && 'found by the pipeline',
  ]
    .filter(Boolean)
    .join(', ');
}
