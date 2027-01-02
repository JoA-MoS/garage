import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Button, Problem } from '../parts';

import { ownerBefore } from './analysis/ball-owner';
import type { Earlier } from './analysis/offside';
import { overlayOf, shapesOf } from './analysis/shapes';
import type { Overlay } from './analysis/shapes';
import { FieldMap } from './field-map';
import { FilmOverlay } from './film-overlay';
import type { GameInfo, Moment, Place, Side } from './moment';
import {
  keepChoice,
  keepSpaceInShirts,
  PLACES,
  readChoice,
  readSpaceInShirts,
} from './overlay-choice';
import type { Choice, OverlayPlace } from './overlay-choice';
import type { TrackingLinks } from './tracking';
import { useTracking } from './use-tracking';
import { VideoPlayer } from './video-player';
import type { VideoPlayerHandle } from './video-player';
import { beginWhatIf, describePasses, movePiece, putBack } from './what-if';
import type { Piece, WhatIf } from './what-if';

const NAMES: [Overlay, string][] = [
  ['numbers', 'Shirt numbers'],
  ['lanes', 'Passing lanes'],
  ['shot', 'Shooting window'],
  ['space', 'Space'],
  ['offside', 'Offside line'],
];
/** Blue and pink. They differ from each other and the grass, as shirts may not. */
const SPACE: Record<Side, string> = {
  us: 'rgb(40, 150, 235)',
  them: 'rgb(235, 60, 175)',
};
const NOWHERE: Earlier = () => null;

/** The film, the map beside it, and what is drawn on both. */
export function ReplayScreen({
  film,
  links,
  onStale,
}: {
  film: string;
  links: TrackingLinks;
  /** A link has ended. Others may come as `film` and `links`. */
  onStale: () => void;
}) {
  const player = useRef<VideoPlayerHandle>(null);
  const { tracking, version } = useTracking(links, onStale);
  const [frame, setFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [chosen, setChosen] = useState(readChoice);
  const [isSpaceInShirts, setIsSpaceInShirts] = useState(readSpaceInShirts);
  const { box, isLarge, setIsLarge } = useLarge();

  useEffect(() => tracking?.want(frame), [tracking, frame]);

  const game = tracking?.info ?? null;
  const spaceColours = (isSpaceInShirts && game?.colours) || SPACE;
  const found = tracking?.at(frame) ?? 'loading';
  // Without the camera's place, the others aren't known either
  const filmed = typeof found !== 'string' && found.toFilm ? found : null;

  const [whatIf, setWhatIf] = useState<WhatIf | null>(null);
  const [picked, setPicked] = useState<Piece | null>(null);
  /** Where lanes are on for What if, and not by the coach's choice. */
  const [lanesAnyway, setLanesAnyway] = useState<readonly OverlayPlace[]>([]);
  const [spoken, setSpoken] = useState('');
  /** What the coach wanted to do, until they say that their moves may go. */
  const [waiting, setWaiting] = useState<(() => void) | null>(null);
  const dragStart = useRef<WhatIf | null>(null);

  const moment = whatIf?.now ?? filmed;
  const on = useMemo((): Choice => {
    const at = (place: OverlayPlace) =>
      lanesAnyway.includes(place)
        ? new Set([...chosen[place], 'lanes' as const])
        : chosen[place];
    return { film: at('film'), map: at('map') };
  }, [chosen, lanesAnyway]);
  const isOnAnywhere = (overlay: Overlay) =>
    PLACES.some((place) => on[place].has(overlay));
  const before = useCallback(
    (now: Moment): Earlier =>
      (framesBack) => {
        const then = tracking?.at(now.frame - framesBack);
        return then && typeof then !== 'string' ? then : null;
      },
    [tracking],
  );
  const shapes = useMemo(() => {
    void version; // `tracking` has other things to give now
    if (!moment || !game) return { film: [], map: [] };
    const earlier = before(moment);
    const all = shapesOf(
      moment,
      game,
      new Set([...on.film, ...on.map]),
      whatIf
        ? { owner: whatIf.owner, earlier: NOWHERE }
        : { owner: ownerBefore(earlier), earlier },
    );
    const at = (place: OverlayPlace) =>
      all.filter((shape) => {
        const overlay = overlayOf(shape);
        return !overlay || on[place].has(overlay);
      });
    return { film: at('film'), map: at('map') };
  }, [moment, game, on, whatIf, before, version]);

  const start = () => {
    if (!filmed) return;
    player.current?.pause();
    // The film may be a picture further by now
    player.current?.seek((filmed.frame + 0.5) / (game?.fps ?? 30));
    setWhatIf(beginWhatIf(filmed, ownerBefore(before(filmed))));
    setLanesAnyway(PLACES);
    setSpoken('');
  };
  const leave = useCallback(() => {
    setWhatIf(null);
    setPicked(null);
    setLanesAnyway([]);
    setWaiting(null);
  }, []);
  /** Whether the film may move now. If not, `go` waits for the answer. */
  const mayMove = (go: () => void): boolean => {
    if (!whatIf) return true;
    if (!whatIf.moved.size) {
      leave();
      return true;
    }
    setWaiting(() => go);
    return false;
  };
  const moveTo = (before: WhatIf, piece: Piece, to: Place) => {
    if (!game) return;
    const after = movePiece(before, piece, to, game);
    setWhatIf(after);
    return after;
  };
  const say = (after: WhatIf | null | undefined) => {
    if (after && game) setSpoken(describePasses(after, game));
  };
  const turn = (
    overlay: Overlay,
    places: readonly OverlayPlace[],
    isOn: boolean,
  ) => {
    const next = { film: new Set(chosen.film), map: new Set(chosen.map) };
    for (const place of places) {
      if (isOn) next[place].add(overlay);
      else next[place].delete(overlay);
    }
    if (overlay === 'lanes') {
      setLanesAnyway(lanesAnyway.filter((place) => !places.includes(place)));
    }
    setChosen(next);
    keepChoice(next);
  };

  // Big video leaves only the film, but What if needs the map
  const isFilmOnly = isLarge && !whatIf;
  return (
    <div
      ref={box}
      className={
        isLarge
          ? 'fixed inset-0 z-[2000] !m-0 overflow-auto bg-gray-50 p-2 dark:bg-slate-950'
          : ''
      }
    >
      <div
        className={`grid gap-4 ${isFilmOnly ? '' : 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]'}`}
      >
        <VideoPlayer
          ref={player}
          src={film}
          fps={game?.fps ?? 30}
          onFrame={setFrame}
          onPlayingChange={setIsPlaying}
          onBroken={onStale}
          mayMove={mayMove}
          isLarge={isFilmOnly}
        >
          <FilmOverlay
            moment={moment}
            shapes={shapes.film}
            game={game}
            spaceColours={spaceColours}
            moved={whatIf?.now.people.filter(({ trackId }) =>
              whatIf.moved.has(trackId),
            )}
          />
          {whatIf && <WhatIfLabel />}
        </VideoPlayer>

        <div className="space-y-3">
          {!isFilmOnly && (
            <>
              <FieldMap
                moment={moment}
                shapes={shapes.map}
                game={game}
                spaceColours={spaceColours}
                onTouchPerson={isPlaying ? undefined : start}
                whatIf={
                  whatIf
                    ? {
                        moved: whatIf.moved,
                        picked,
                        onPick: (piece) => {
                          setPicked(piece);
                          dragStart.current = whatIf;
                        },
                        onDrag: (piece, to) =>
                          // From where it began, so that a player who passes
                          // another doesn't lose the ball to them
                          moveTo(dragStart.current ?? whatIf, piece, to),
                        onDrop: () => say(whatIf),
                        onStep: (piece, by) => {
                          const at = placeOfPiece(whatIf, piece);
                          if (!at) return;
                          setPicked(piece);
                          const to = { x: at.x + by.x, y: at.y + by.y };
                          say(moveTo(whatIf, piece, to));
                        },
                      }
                    : undefined
                }
              >
                {whatIf ? (
                  <WhatIfLabel />
                ) : (
                  <MapNote>
                    {found === 'loading'
                      ? 'Loading…'
                      : found === 'failed'
                        ? null
                        : !filmed
                          ? 'No tracking here'
                          : !filmed.ball &&
                              (isOnAnywhere('lanes') || isOnAnywhere('shot'))
                            ? 'Ball not found here'
                            : null}
                  </MapNote>
                )}
              </FieldMap>
              {found === 'failed' && !whatIf && (
                <div className="space-y-2">
                  <Problem>The tracking can’t be loaded.</Problem>
                  <Button onClick={() => tracking?.retry()}>Try again</Button>
                </div>
              )}
              {game && <Teams game={game} colours={game.colours} />}
              <div
                role="group"
                aria-label="Show"
                className="grid max-w-md grid-cols-[minmax(0,1fr)_auto_auto] gap-1"
              >
                {NAMES.map(([overlay, name]) => (
                  <OverlaySwitches
                    key={overlay}
                    name={name}
                    isOn={{
                      film: on.film.has(overlay),
                      map: on.map.has(overlay),
                    }}
                    onTurn={(places, isOn) => turn(overlay, places, isOn)}
                  />
                ))}
              </div>
              {game && isOnAnywhere('space') && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Teams game={game} colours={spaceColours} of="Space" />
                  <Button
                    aria-pressed={isSpaceInShirts}
                    look={isSpaceInShirts ? 'main' : 'plain'}
                    onClick={() => {
                      setIsSpaceInShirts(!isSpaceInShirts);
                      keepSpaceInShirts(!isSpaceInShirts);
                    }}
                  >
                    Shirt colours
                  </Button>
                </div>
              )}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              aria-pressed={!!whatIf}
              look={whatIf ? 'main' : 'plain'}
              disabled={!whatIf && !filmed}
              onClick={() => {
                if (!whatIf) start();
                else if (mayMove(() => undefined)) leave();
              }}
            >
              What if
            </Button>
            {whatIf && (
              <Button
                disabled={!whatIf.moved.size}
                onClick={() => {
                  const after = putBack(whatIf);
                  setWhatIf(after);
                  say(after);
                }}
              >
                Put back
              </Button>
            )}
            <Button
              aria-pressed={isLarge}
              onClick={() => void setIsLarge(!isLarge)}
            >
              {isLarge ? 'Smaller video' : 'Big video'}
            </Button>
          </div>
          {waiting && (
            <div
              role="alertdialog"
              aria-label="Leave What if?"
              className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
            >
              <p>Leave What if? Your moves will be lost.</p>
              <div className="flex gap-2">
                <Button
                  look="main"
                  autoFocus
                  onClick={() => {
                    leave();
                    // Once the film may move again
                    setTimeout(waiting);
                  }}
                >
                  Leave
                </Button>
                <Button onClick={() => setWaiting(null)}>Stay</Button>
              </div>
            </div>
          )}
          {whatIf && (
            <p className="text-sm text-gray-600 dark:text-slate-400">
              Drag players or the ball on the map, or move them with the arrow
              keys.
            </p>
          )}
          <p role="status" className="sr-only">
            {whatIf ? spoken : ''}
          </p>
        </div>
      </div>
    </div>
  );
}

const placeOfPiece = ({ now }: WhatIf, piece: Piece): Place | null =>
  piece === 'ball'
    ? now.ball
    : ([...now.people, ...now.lastSeen].find(
        ({ trackId }) => trackId === piece,
      ) ?? null);

const PLACE_NAMES = { film: 'Video', map: 'Map' };

/** One overlay: its name, for both places at once, and one for each. */
const OverlaySwitches = ({
  name,
  isOn,
  onTurn,
}: {
  name: string;
  isOn: Record<OverlayPlace, boolean>;
  onTurn: (places: readonly OverlayPlace[], isOn: boolean) => void;
}) => {
  const isOnInBoth = isOn.film && isOn.map;
  return (
    <>
      <Button
        aria-pressed={isOnInBoth || (isOn.film || isOn.map ? 'mixed' : false)}
        look={isOnInBoth ? 'main' : 'plain'}
        className="text-left"
        onClick={() => onTurn(PLACES, !isOnInBoth)}
      >
        {name}
      </Button>
      {PLACES.map((place) => (
        <Button
          key={place}
          aria-label={`${name} on the ${PLACE_NAMES[place].toLowerCase()}`}
          aria-pressed={isOn[place]}
          look={isOn[place] ? 'main' : 'plain'}
          onClick={() => onTurn([place], !isOn[place])}
        >
          {PLACE_NAMES[place]}
        </Button>
      ))}
    </>
  );
};

/** Which colour is which team's. */
const Teams = ({
  game,
  colours,
  of,
}: {
  game: GameInfo;
  colours: Record<Side, string>;
  /** What has these colours, if not the players. */
  of?: string;
}) => (
  <ul
    aria-label={of ?? 'Teams'}
    className="flex flex-wrap gap-x-4 text-sm text-gray-700 dark:text-slate-300"
  >
    {(['us', 'them'] as const).map((side) => (
      <li key={side} className="flex items-center gap-1.5">
        <span
          className={`h-3 w-3 border border-gray-400 dark:border-slate-500 ${of ? '' : 'rounded-full'}`}
          style={{ background: colours[side] }}
        />
        {game.teams[side]}
        {of && ` ${of.toLowerCase()}`}
      </li>
    ))}
  </ul>
);

const WhatIfLabel = () => (
  <span className="pointer-events-none absolute left-2 top-2 rounded bg-amber-300 px-2 py-0.5 text-sm font-bold text-black">
    What if
  </span>
);

const MapNote = ({ children }: { children: string | null }) =>
  children && (
    <span className="pointer-events-none absolute inset-x-0 top-2 mx-auto w-fit rounded bg-black/60 px-2 py-0.5 text-sm text-white">
      {children}
    </span>
  );

/** Big video: over the whole page, and the whole screen where that is allowed. */
function useLarge() {
  const box = useRef<HTMLDivElement>(null);
  const [isLarge, setIsLargeHere] = useState(false);

  useEffect(() => {
    if (!isLarge) return;
    const changed = () => {
      if (!document.fullscreenElement) setIsLargeHere(false);
    };
    const press = ({ key }: KeyboardEvent) => {
      if (key === 'Escape') setIsLargeHere(false);
    };
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('keydown', press);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      document.removeEventListener('keydown', press);
    };
  }, [isLarge]);

  const setIsLarge = async (next: boolean) => {
    setIsLargeHere(next);
    try {
      if (next) await box.current?.requestFullscreen?.();
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      // Not allowed. It still fills the page.
    }
  };
  return { box, isLarge, setIsLarge };
}
