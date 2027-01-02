import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';

import { Button, Problem } from '../parts';
import { beginSizes, lengthText, readSizes } from '../questions/field-sizes';

import { findPlaces } from './find-place';
import type { FoundPlace } from './find-place';
import { measure, readPlace, unusualSize } from './measure';
import type { Clicks, LineName, Place } from './measure';
import type { MapPoint, View } from './satellite-map';

// Only who measures gets the code of the map
const SatelliteMap = lazy(() => import('./satellite-map'));

/** The streets around an address, to find the field by. */
const AROUND = 16;
/** The whole field, and some room for coordinates that are beside it. */
const FIELD = 18;

type Target = LineName | 'spot';
const WORDS: Record<Target, string> = {
  goal_a: 'one goal line',
  goal_b: 'the other goal line',
  near: 'the near touchline',
  far: 'the far touchline',
  spot: 'the centre spot',
};
const COLORS: Record<Target, string> = {
  goal_a: '#fde047',
  goal_b: '#fb923c',
  near: '#38bdf8',
  far: '#f472b6',
  spot: '#f472b6',
};

interface Progress {
  clicks: Clicks;
  /** Whether the centre spot stands in for the far touchline. */
  usesSpot: boolean;
  /** What to click now. Null once all is done. */
  asked: Target | null;
}

const NOTHING: Progress = { clicks: {}, usesSpot: false, asked: 'goal_a' };

interface Props {
  esriKey: string;
  /** On the field, of one team. */
  players: number;
  onUse: (size: { length_m: number; width_m: number }) => void;
  /** To type the size instead. */
  onType: () => void;
}

/** Measures a field by clicking its lines. The places stay in this page. */
export function MeasureField({ esriKey, players, onUse, onType }: Props) {
  const [text, setText] = useState('');
  const [isLooking, setIsLooking] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [centre, setCentre] = useState<View>();
  /** Where the address may be, until the field is clicked. */
  const [found, setFound] = useState<FoundPlace[]>([]);
  const search = useRef<AbortController>();
  useEffect(() => () => search.current?.abort(), []);
  const [hasNoPhoto, setHasNoPhoto] = useState(false);
  const [past, setPast] = useState<Progress[]>([]);
  const [now, setNow] = useState(NOTHING);
  /** Points at another place are of another field. */
  const beginAt = (view: View, places: FoundPlace[] = []) => {
    setPast([]);
    setNow(NOTHING);
    setFound(places);
    setCentre(view);
  };
  const change = (next: Omit<Progress, 'asked'>, asked = nextOf(next)) => {
    setPast([...past, now]);
    setNow({ ...next, asked });
  };

  const go = async () => {
    search.current?.abort();
    const { signal } = (search.current = new AbortController());
    setProblem(undefined);
    setIsLooking(false);
    const address = text.trim();
    if (!address) return;
    const place = readPlace(address);
    if (place) {
      beginAt({ ...place, zoom: FIELD });
      return;
    }
    setIsLooking(true);
    try {
      const places = await findPlaces(address, esriKey, signal);
      if (signal.aborted) return;
      if (places.length) {
        beginAt(around(places[0]), places);
      } else {
        setProblem(
          'No such address was found. Add the town, or try a street nearby.',
        );
      }
    } catch {
      if (signal.aborted) return;
      setProblem(
        "Addresses can't be looked up now. Try again, paste the field's coordinates, or type the size instead.",
      );
    }
    setIsLooking(false);
  };

  const isFinding = found.length > 0;
  const { clicks, usesSpot, asked } = now;
  // The film's live updates must not end a drag
  const points = useMemo(() => pointsOf(clicks), [clicks]);
  const { length_m, width_m, problems } = measure(clicks);
  const size =
    length_m !== null && width_m !== null ? { length_m, width_m } : null;
  const refused = size && readSizes(beginSizes(size)).problem;
  const unusual =
    size && !refused && unusualSize(size.length_m, size.width_m, players);

  return (
    <section aria-label="Measure a new field" className="space-y-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void go();
        }}
      >
        <label className="text-sm">
          <span className="block font-medium">Address of the field</span>
          <input
            value={text}
            autoComplete="off"
            placeholder="Street and town"
            onChange={({ target }) => setText(target.value)}
            className="min-h-11 w-80 max-w-full rounded border border-gray-300 px-2 py-1 dark:border-slate-600"
          />
        </label>
        <Button type="submit" look={centre ? 'plain' : 'main'}>
          Go
        </Button>
      </form>
      {isLooking && (
        <p role="status" className="text-gray-500 dark:text-slate-400">
          Looking for the address…
        </p>
      )}
      {problem && <Problem>{problem}</Problem>}
      {hasNoPhoto && (
        <Problem>
          The satellite photo can&apos;t be loaded. You can type the size
          instead.
        </Problem>
      )}

      {found.length > 1 && (
        <div className="space-y-1">
          <p className="text-sm">
            Not the right place? It may be one of these:
          </p>
          <ul className="flex flex-wrap gap-2">
            {found.map((place) => (
              <li key={place.address}>
                <Button
                  aria-pressed={
                    place.lat === centre?.lat && place.lng === centre.lng
                  }
                  onClick={() => setCentre(around(place))}
                >
                  {place.address}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {centre && (
        <>
          <p data-testid="asked-line" className="text-lg font-medium">
            {isFinding
              ? 'Drag the photo until you see it, then click the middle of your field.'
              : !asked
                ? 'All lines are done. Choose one below to click it again.'
                : asked === 'spot'
                  ? `Click ${WORDS.spot}.`
                  : `Click two points on ${WORDS[asked]}, far apart.`}
          </p>
          <NoMap onFailed={() => setHasNoPhoto(true)}>
            <Suspense
              fallback={
                <p className="text-gray-500 dark:text-slate-400">Loading…</p>
              }
            >
              <SatelliteMap
                esriKey={esriKey}
                centre={centre}
                points={points}
                onClick={(place) => {
                  if (isFinding) {
                    setFound([]);
                    setCentre({ ...place, zoom: FIELD });
                    return;
                  }
                  if (!asked) return;
                  const next = click(now, asked, place);
                  // First all of this line, also if another has begun
                  change(
                    next,
                    isDone(next.clicks, asked) ? nextOf(next) : asked,
                  );
                }}
                onMove={(id, place) =>
                  change({ usesSpot, clicks: move(clicks, id, place) }, asked)
                }
                onProblem={() => setHasNoPhoto(true)}
              />
            </Suspense>
          </NoMap>
          {!isFinding && (
            <>
              <ol className="flex flex-wrap gap-2 text-sm">
                {targets(usesSpot).map((target) => (
                  <li key={target}>
                    <button
                      type="button"
                      aria-pressed={target === asked}
                      onClick={() => setNow({ ...now, asked: target })}
                      className={`min-h-11 rounded border px-3 py-1 ${
                        target === asked
                          ? 'border-yellow-500 bg-yellow-50 dark:bg-yellow-950/40'
                          : 'border-gray-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                      }`}
                    >
                      <span
                        aria-hidden
                        className="mr-1 inline-block h-3 w-3 rounded-full border border-gray-400 dark:border-slate-500"
                        style={{ background: COLORS[target] }}
                      />
                      {WORDS[target]}
                      {isDone(clicks, target) && ' ✓ done'}
                    </button>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!past.length}
                  onClick={() => {
                    setNow(past[past.length - 1]);
                    setPast(past.slice(0, -1));
                  }}
                >
                  Undo
                </Button>
                {usesSpot ? (
                  <Button
                    onClick={() =>
                      change({
                        usesSpot: false,
                        clicks: { ...clicks, spot: undefined },
                      })
                    }
                  >
                    Use the far touchline instead
                  </Button>
                ) : (
                  asked === 'far' && (
                    <Button
                      onClick={() =>
                        change({
                          usesSpot: true,
                          clicks: { ...clicks, far: undefined },
                        })
                      }
                    >
                      It&apos;s hidden: use the centre spot
                    </Button>
                  )
                )}
              </div>
              <div aria-live="polite" className="space-y-1">
                {length_m !== null && <p>Length {lengthText(length_m)}</p>}
                {width_m !== null && <p>Width {lengthText(width_m)}</p>}
                {[...problems, unusual].map(
                  (words) =>
                    words && (
                      <p
                        key={words}
                        className="text-sm text-amber-800 dark:text-amber-200"
                      >
                        {words}
                      </p>
                    ),
                )}
                {refused && (
                  <p className="text-sm text-red-700 dark:text-red-300">
                    {refused}
                  </p>
                )}
              </div>
            </>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {centre && !isFinding && (
          <Button
            look="main"
            disabled={!size || !!refused}
            onClick={() => size && onUse(size)}
          >
            Use this size
          </Button>
        )}
        <Button onClick={onType}>Type the size instead</Button>
      </div>
    </section>
  );
}

const around = ({ lat, lng }: Place): View => ({ lat, lng, zoom: AROUND });

const targets = (usesSpot: boolean): Target[] => [
  'goal_a',
  'goal_b',
  'near',
  usesSpot ? 'spot' : 'far',
];

const isDone = (clicks: Clicks, target: Target): boolean =>
  target === 'spot' ? !!clicks.spot : clicks[target]?.length === 2;

/** The one that has begun, or else the first without its points. */
function nextOf({ clicks, usesSpot }: Omit<Progress, 'asked'>): Target | null {
  const open = targets(usesSpot).filter((target) => !isDone(clicks, target));
  const begun = open.find(
    (target) => target !== 'spot' && clicks[target]?.length,
  );
  return begun ?? open[0] ?? null;
}

/** With this point. A line that has its two begins anew. */
function click(
  { clicks, usesSpot }: Progress,
  target: Target,
  place: Place,
): Omit<Progress, 'asked'> {
  if (target === 'spot') {
    return { usesSpot, clicks: { ...clicks, spot: place } };
  }
  const before = clicks[target] ?? [];
  const points = before.length < 2 ? [...before, place] : [place];
  return { usesSpot, clicks: { ...clicks, [target]: points } };
}

/** For the map, each with an id that `move` understands. */
function pointsOf({ spot, ...lines }: Clicks): MapPoint[] {
  const point = (line: Target, place: Place, i: number): MapPoint => ({
    ...place,
    id: `${line} ${i}`,
    line,
    color: COLORS[line],
  });
  return [
    ...(['goal_a', 'goal_b', 'near', 'far'] as const).flatMap((line) =>
      (lines[line] ?? []).map((place, i) => point(line, place, i)),
    ),
    ...(spot ? [point('spot', spot, 0)] : []),
  ];
}

function move(clicks: Clicks, id: string, place: Place): Clicks {
  const [line, number] = id.split(' ') as [Target, string];
  if (line === 'spot') return { ...clicks, spot: place };
  const points = clicks[line]?.map((old, i) =>
    i === Number(number) ? place : old,
  );
  return { ...clicks, [line]: points };
}

/** The map's code may not arrive, as after an update of the app. */
class NoMap extends Component<{ onFailed: () => void; children: ReactNode }> {
  override state = { hasFailed: false };
  static getDerivedStateFromError() {
    return { hasFailed: true };
  }
  override componentDidCatch() {
    this.props.onFailed();
  }
  override render() {
    return this.state.hasFailed ? null : this.props.children;
  }
}
