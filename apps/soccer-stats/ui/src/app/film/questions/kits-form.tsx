import { useId, useState } from 'react';
import type { ReactNode } from 'react';

import type { FilmQuestion } from '../film-operations';
import { Button } from '../parts';
import { usePictureLink } from '../run/use-run';

/** As the worker calls them; null for people of several kinds. */
export const KITS: { means: string | null; words: string }[] = [
  { means: 'us', words: 'Our players' },
  { means: 'us_gk', words: 'Our keeper' },
  { means: 'them', words: 'Their players' },
  { means: 'them_gk', words: 'Their keeper' },
  { means: 'official', words: 'Referee' },
  { means: 'ignore', words: 'Ignore' },
  { means: null, words: 'Mixed' },
];

type Names = Record<string, string | null>;

export interface KitsAnswer {
  names?: Names;
  split?: number;
  unsplit?: number;
}

interface Group {
  id: number;
  /** Of all people seen, from 0 to 1. */
  share: number;
  tracks: number;
}

interface Details {
  proposal: string;
  groups: Group[];
  /** Those that must have a name. */
  missing: number[];
  /** Groups that were split, in that order. */
  splits: number[];
}

interface Previous {
  groups: { id: number; means: string | null }[];
  groups_proposal: string | null;
}

/** Who wears the colours of each group. */
export function KitsForm({
  question,
  onSend,
  isSent,
}: {
  question: FilmQuestion;
  onSend: (answer: KitsAnswer) => void;
  isSent?: boolean;
}) {
  const { groups, missing, splits } = question.details as Details;
  const [names, setNames] = useState(() => chosenAlready(question));
  const sheet = usePictureLink(question.id, question.pictures[0] ?? '');
  const [splitting, setSplitting] = useState<number>();
  const isOpen = (id: number) => names[id] === undefined;
  const open = missing.filter(isOpen);
  const lastSplit = splits.at(-1);

  /** Of the groups that this leaves as they are. */
  const change = (what: KitsAnswer, changed: number[]) => {
    const kept = Object.entries(names).filter(
      ([id]) => !changed.includes(Number(id)),
    );
    onSend(
      kept.length ? { ...what, names: Object.fromEntries(kept) } : { ...what },
    );
  };

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-gray-600 dark:text-slate-400">
        {isSent ? 'There is nothing to choose now.' : HELP}
      </p>
      {groups.map((group, i) => (
        <GroupRow
          key={group.id}
          group={group}
          picture={
            <SheetRow
              sheet={sheet}
              id={group.id}
              row={i}
              rows={groups.length}
            />
          }
          means={names[group.id]}
          isSent={isSent}
          onChoose={(means) => {
            const next = { ...names };
            if (means === undefined) delete next[group.id];
            else next[group.id] = means;
            setNames(next);
          }}
          onSplit={() => {
            setSplitting(group.id);
            change({ split: group.id }, [group.id]);
          }}
        />
      ))}
      {!isSent && lastSplit !== undefined && (
        <Button
          onClick={() => {
            setSplitting(undefined);
            // The newest group is the part that the split has made
            change({ unsplit: lastSplit }, [
              lastSplit,
              Math.max(...groups.map(({ id }) => id)),
            ]);
          }}
        >
          Undo the split of group {lastSplit}
        </Button>
      )}
      {isSent && splitting !== undefined && (
        <p>Only group {splitting} is being split. Then you are asked again.</p>
      )}
      {!isSent && open.length > 0 && (
        <p className="text-sm text-gray-600 dark:text-slate-400">
          Still to choose: {open.map((id) => `group ${id}`).join(', ')}
        </p>
      )}
      {!isSent && (
        <Button
          look="main"
          disabled={open.length > 0 || !Object.keys(names).length}
          onClick={() => {
            setSplitting(undefined);
            onSend({ names });
          }}
        >
          Send
        </Button>
      )}
    </div>
  );
}

const HELP =
  "Choose who most of the people in each group are. A few wrong pictures in a group don't matter. Split a group only if it mixes two kits.";
const MIXED = 'mixed';

/**
 * One group's row of the sheet, which has a row for each group, all as high.
 * Opens the whole sheet.
 */
function SheetRow({
  sheet,
  id,
  row,
  rows,
}: {
  sheet: string;
  id: number;
  row: number;
  rows: number;
}) {
  const [aspectRatio, setAspectRatio] = useState<string>();
  return (
    <a
      href={sheet}
      target="_blank"
      rel="noreferrer"
      className="mb-2 block overflow-hidden"
      style={{ aspectRatio }}
    >
      <img
        src={sheet}
        alt={`Group ${id} on film`}
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) =>
          setAspectRatio(`${naturalWidth} / ${naturalHeight / rows}`)
        }
        className="w-full"
        style={{ transform: `translateY(-${(100 * row) / rows}%)` }}
      />
    </a>
  );
}

function GroupRow({
  group: { id, share, tracks },
  picture,
  means,
  isSent,
  onChoose,
  onSplit,
}: {
  group: Group;
  picture: ReactNode;
  means: string | null | undefined;
  isSent?: boolean;
  onChoose: (means: string | null | undefined) => void;
  onSplit: () => void;
}) {
  const selectId = useId();
  const percent = Math.round(100 * share);
  const words = KITS.find((kit) => kit.means === means)?.words;
  return (
    <fieldset className="rounded border border-gray-200 p-3 dark:border-slate-700">
      <legend className="px-1 text-sm font-medium">
        Group {id} · {percent ? `${percent}%` : 'under 1%'} of the people
      </legend>
      {picture}
      {isSent ? (
        <p>{words}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={selectId} className="sr-only">
            Who is group {id}?
          </label>
          <select
            id={selectId}
            value={means === undefined ? '' : (means ?? MIXED)}
            onChange={({ target: { value } }) =>
              onChoose(
                value === '' ? undefined : value === MIXED ? null : value,
              )
            }
            className="min-h-11 rounded border border-gray-300 px-2 py-2 text-sm dark:border-slate-600"
          >
            <option value="">Choose…</option>
            {KITS.map(({ means, words }) => (
              <option key={words} value={means ?? MIXED}>
                {words}
              </option>
            ))}
          </select>
          <Button disabled={tracks < 2} onClick={onSplit}>
            These are two kinds of people
          </Button>
        </div>
      )}
    </fieldset>
  );
}

function chosenAlready({ details, proposed, previous }: FilmQuestion): Names {
  const { groups, proposal } = details as Details;
  const earlier = previous as Previous | null;
  const names: Names = {};
  if (earlier?.groups_proposal === proposal) {
    for (const { id, means } of earlier.groups) names[id] = means;
  }
  Object.assign(names, proposed);
  const isHere = (id: string) => groups.some((group) => `${group.id}` === id);
  return Object.fromEntries(Object.entries(names).filter(([id]) => isHere(id)));
}
