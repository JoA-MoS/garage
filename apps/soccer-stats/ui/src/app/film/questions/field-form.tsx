import { useState } from 'react';

import { FieldChoice } from '../fields/field-choice';
import type { FilmQuestion } from '../film-operations';
import { Button } from '../parts';
import { usePictureLink } from '../run/use-run';
import { useIsNarrow } from '../use-is-narrow';

import { FieldDrawing } from './field-drawing';
import { begin, mark, movable, skip } from './field-marks';
import type { Marking, Marks } from './field-marks';
import { beginSizes, readSizes } from './field-sizes';
import type { FieldSizes } from './field-sizes';
import { MarkingPicture } from './marking-picture';

/** As many as the worker needs to place the field. */
const ENOUGH = 6;

const LINES = [
  { name: 'touchlines', words: 'Touchlines', isUsual: true },
  { name: 'goal_lines', words: 'Goal lines', isUsual: true },
  { name: 'halfway', words: 'Halfway line', isUsual: true },
  {
    name: 'football_yards',
    words: 'American football yard lines',
    isUsual: false,
  },
];

interface Details {
  /** The id of the panorama. Points on another one mean nothing. */
  panorama: string;
  marks: string[];
  meanings: Record<string, string>;
  help: string;
}

/** The section `field` of the settings. */
export type Field = Partial<FieldSizes> & {
  snap_lines?: string[];
  marks?: Marks;
  marks_panorama?: string | null;
};

export type FieldAnswer = FieldSizes & { snap_lines: string[]; marks: Marks };

interface Props {
  /** Whose saved fields to offer. */
  teamId: string;
  question: FilmQuestion;
  /** The video's settings. */
  settings: Record<string, unknown>;
  onSend: (answer: FieldAnswer) => void;
  isSent?: boolean;
}

/** The worker's message, with the names of the points as the form has them. */
export function fieldMessage({ message, details }: FilmQuestion): string {
  const { marks, meanings } = details as Details;
  return message.replace(/"(\w+)"/g, (quoted, name: string) =>
    meanings[name]
      ? `the ${meanings[name]} (${marks.indexOf(name) + 1})`
      : quoted,
  );
}

/** The size of the field, its lines, and where its points are in the picture. */
export function FieldForm(props: Props) {
  const isNarrow = useIsNarrow();
  // Once it is open it stays, for it holds the points
  const [isOpen, setIsOpen] = useState(!isNarrow);
  if (!isNarrow && !isOpen) setIsOpen(true);
  return !isOpen ? (
    <p>Marking the field needs a bigger screen. Open this page on a laptop.</p>
  ) : (
    <WideForm {...props} />
  );
}

function WideForm({ teamId, question, settings, onSend, isSent }: Props) {
  const {
    panorama,
    marks: order,
    meanings,
    help,
  } = question.details as Details;
  const field = (settings['field'] ?? {}) as Field;
  const [sizes, setSizes] = useState(() => beginSizes(field));
  const [lines, setLines] = useState(() =>
    field.snap_lines?.length
      ? field.snap_lines
      : LINES.filter(({ isUsual }) => isUsual).map(({ name }) => name),
  );
  const [past, setPast] = useState<Marking[]>([]);
  const [now, setNow] = useState(() =>
    begin(order, marksOn(panorama, field, question.previous as Field | null)),
  );
  const change = (next: Marking) => {
    setPast([...past, now]);
    setNow(next);
  };

  const link = question.pictures[0] ?? '';
  const steady = usePictureLink(question.id, link);
  const { sizes: read, problem } = readSizes(sizes);
  const missing = ENOUGH - Object.keys(now.marks).length;
  const chosen = movable(now);
  const players = settings['players_on_field'];

  return (
    <div className="space-y-5">
      <FieldChoice
        teamId={teamId}
        players={typeof players === 'number' ? players : 9}
        value={{ sizes, lines }}
        onChange={(next) => {
          setSizes(next.sizes);
          setLines(next.lines);
        }}
      />

      <div className="flex flex-wrap items-center gap-4">
        <FieldDrawing point={now.asked} />
        <div className="space-y-2">
          <p data-testid="asked-point" className="text-lg font-medium">
            {now.asked
              ? `Click this point: ${meanings[now.asked]}`
              : 'That was the last point. Choose one below to change it.'}
          </p>
          <p className="max-w-prose text-sm text-gray-600">
            {help} Arrow keys move the last point.
          </p>
          <div className="flex gap-2">
            <Button
              disabled={!now.asked}
              onClick={() => change(skip(now, order))}
            >
              Can&apos;t see it
            </Button>
            <Button
              disabled={!past.length}
              onClick={() => {
                setNow(past[past.length - 1]);
                setPast(past.slice(0, -1));
              }}
            >
              Undo
            </Button>
          </div>
        </div>
      </div>

      <MarkingPicture
        link={steady}
        marks={now.marks}
        order={order}
        chosen={chosen}
        onMark={(point) => now.asked && change(mark(now, order, point))}
        onMove={(point) =>
          chosen && change({ ...now, marks: { ...now.marks, [chosen]: point } })
        }
      />

      <ol className="flex flex-wrap gap-2 text-sm">
        {order.map((name, i) => (
          <li key={name}>
            <button
              type="button"
              aria-pressed={name === now.asked}
              onClick={() => setNow({ ...now, asked: name })}
              className={`min-h-11 min-w-11 rounded border px-2 py-1 ${
                name === now.asked
                  ? 'border-yellow-500 bg-yellow-50'
                  : 'border-gray-300 bg-white'
              }`}
            >
              {meanings[name]} ({i + 1}){' '}
              {now.marks[name]
                ? '✓'
                : now.skipped.includes(name) && "· can't see it"}
            </button>
          </li>
        ))}
      </ol>

      <fieldset className="text-sm">
        <legend className="font-medium">
          Which lines are painted clearly?
        </legend>
        <div className="mt-1 flex flex-wrap gap-4">
          {LINES.map(({ name, words }) => (
            <label key={name} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={lines.includes(name)}
                onChange={({ target }) =>
                  setLines(
                    target.checked
                      ? [...lines, name]
                      : lines.filter((line) => line !== name),
                  )
                }
              />
              {words}
            </label>
          ))}
        </div>
      </fieldset>

      {problem && <p className="text-sm text-red-700">{problem}</p>}
      {!isSent && (
        <Button
          look="main"
          disabled={missing > 0 || !read}
          onClick={() =>
            read && onSend({ ...read, snap_lines: lines, marks: now.marks })
          }
        >
          {missing > 0
            ? `${missing} more ${missing === 1 ? 'point' : 'points'} needed`
            : 'Done'}
        </Button>
      )}
    </div>
  );
}

/** The points that were made on this panorama, now or before. */
const marksOn = (panorama: string, ...fields: (Field | null)[]): Marks =>
  fields.find(
    (field) =>
      field?.marks_panorama === panorama &&
      Object.keys(field.marks ?? {}).length,
  )?.marks ?? {};
