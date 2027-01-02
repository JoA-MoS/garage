import { useState } from 'react';

/** In metres. */
export const YARD = 0.9144;
const FOOT = 0.3048;

/** In metres, as the worker has them: for 9v9. */
const BOXES = {
  penalty_w: 36 * YARD,
  penalty_d: 14 * YARD,
  goal_area_w: 12 * YARD,
  goal_area_d: 5 * YARD,
  circle_r: 8 * YARD,
  goal_w: 18.5 * FOOT,
};
type Box = keyof typeof BOXES;
const BOX_WORDS: Record<Box, string> = {
  penalty_w: 'Penalty area width',
  penalty_d: 'Penalty area depth',
  goal_area_w: 'Goal area width',
  goal_area_d: 'Goal area depth',
  circle_r: 'Centre circle radius',
  goal_w: 'Goal width',
};
const BOX_NAMES = Object.keys(BOXES) as Box[];
const PLAYERS_OF_BOXES = 9;

type Name = 'length_m' | 'width_m' | Box;
type Unit = 'metres' | 'yards';

export interface FieldSizes {
  length_m: number;
  width_m: number;
  /** Only if the coach has changed one. The worker takes them as a whole. */
  boxes?: Record<Box, number>;
}

export interface SizesSoFar {
  unit: Unit;
  /** In metres, not rounded; null for what is no number. */
  metres: Record<Name, number | null>;
  /** As typed. */
  texts: Partial<Record<Name, string>>;
  boxesBefore: Record<Box, number>;
}

export function beginSizes(
  field: Partial<Omit<FieldSizes, 'boxes'>> & {
    boxes?: Partial<Record<Box, number>>;
  },
): SizesSoFar {
  const boxesBefore = { ...BOXES, ...field.boxes };
  return {
    unit: 'metres',
    metres: {
      length_m: field.length_m ?? null,
      width_m: field.width_m ?? null,
      ...boxesBefore,
    },
    texts: {},
    boxesBefore,
  };
}

/** Other sizes in place of these: those of a saved field. */
export function fillSizes(
  { unit, boxesBefore }: SizesSoFar,
  field: {
    length_m: number;
    width_m: number;
    /** Null for the usual ones. */
    boxes?: Partial<Record<Box, number>> | null;
  },
): SizesSoFar {
  const { metres } = beginSizes({ ...field, boxes: field.boxes ?? undefined });
  // As before, for what differs from that is what has to be sent
  return { unit, metres, texts: {}, boxesBefore };
}

/** As "72.5 m (79.3 yards)". */
export const lengthText = (metres: number): string =>
  `${metres.toFixed(1)} m (${(metres / YARD).toFixed(1)} yards)`;

/** All six in metres, or null if one is missing. */
export function allBoxes({ metres }: SizesSoFar): Record<Box, number> | null {
  const boxes = BOX_NAMES.map((name) => [name, metres[name]] as const);
  return boxes.every(([, size]) => size)
    ? (Object.fromEntries(boxes) as Record<Box, number>)
    : null;
}

/** The sizes to send, or what is wrong with them. */
export function readSizes({ metres, texts, boxesBefore }: SizesSoFar): {
  sizes?: FieldSizes;
  problem?: string;
} {
  const { length_m, width_m, ...boxes } = metres;
  const isEmpty = (name: Name) => metres[name] === null && !texts[name];
  if (isEmpty('length_m') || isEmpty('width_m')) {
    return { problem: "Enter the field's length and width." };
  }
  if (length_m === null || length_m < 40 || length_m > 120) {
    return { problem: 'The length must be 40 to 120 m (44 to 131 yards).' };
  }
  if (width_m === null || width_m < 25 || width_m > 80) {
    return { problem: 'The width must be 25 to 80 m (28 to 87 yards).' };
  }
  if (length_m <= width_m) {
    return { problem: 'The length must be more than the width.' };
  }
  const sizes = { length_m, width_m };
  if (BOX_NAMES.every((name) => boxes[name] === boxesBefore[name])) {
    return { sizes };
  }
  if (!BOX_NAMES.every((name) => (boxes[name] ?? 0) > 0)) {
    return { problem: 'Enter a size for each box.' };
  }
  return { sizes: { ...sizes, boxes: boxes as Record<Box, number> } };
}

export function SizeInputs({
  value,
  players,
  onChange,
}: {
  value: SizesSoFar;
  /** On the field, of one team. */
  players: number;
  onChange: (value: SizesSoFar) => void;
}) {
  const { unit, metres, texts } = value;
  const isOther = players !== PLAYERS_OF_BOXES;
  const [isOpen, setIsOpen] = useState(isOther);
  const perUnit = unit === 'yards' ? YARD : 1;

  const input = (name: Name, label: string) => {
    const known = metres[name];
    const text =
      texts[name] ??
      (known === null ? '' : `${Number((known / perUnit).toFixed(2))}`);
    return (
      <label key={name} className="text-sm">
        <span className="block font-medium">{label}</span>
        <input
          inputMode="decimal"
          value={text}
          onChange={({ target }) =>
            onChange({
              ...value,
              metres: { ...metres, [name]: read(target.value, perUnit) },
              texts: { ...texts, [name]: target.value },
            })
          }
          className="min-h-11 w-28 rounded border border-gray-300 px-2 py-1 dark:border-slate-600"
        />
      </label>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-4">
        {input('length_m', 'Length')}
        {input('width_m', 'Width')}
        {(['metres', 'yards'] as const).map((name) => (
          <label
            key={name}
            className="flex min-h-11 items-center gap-1 text-sm"
          >
            <input
              type="radio"
              checked={unit === name}
              onChange={() =>
                // What is no number stays as it was typed
                onChange({
                  ...value,
                  unit: name,
                  texts: Object.fromEntries(
                    Object.entries(texts).filter(
                      ([key]) => metres[key as Name] === null,
                    ),
                  ),
                })
              }
            />
            {name}
          </label>
        ))}
      </div>
      <details
        open={isOpen}
        onToggle={({ currentTarget }) => setIsOpen(currentTarget.open)}
        className="text-sm"
      >
        <summary className="cursor-pointer">
          Sizes of the boxes, circle and goals
        </summary>
        {isOther && (
          <p className="mt-2 text-amber-800 dark:text-amber-200">
            These box sizes are for 9v9. Check them.
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-4">
          {BOX_NAMES.map((name) => input(name, BOX_WORDS[name]))}
        </div>
      </details>
    </div>
  );
}

function read(text: string, perUnit: number): number | null {
  const number = Number(text.trim().replace(',', '.') || NaN);
  return Number.isFinite(number) ? number * perUnit : null;
}
