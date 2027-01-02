import { ballOwner } from './analysis/ball-owner';
import { passingLanes } from './analysis/lanes';
import type { GameInfo, Moment, Person, Place } from './moment';

/** Somebody by their track, seen or last seen, or the ball. */
export type Piece = number | 'ball';

/** A copy of a moment, in which the coach moves players and the ball. */
export interface WhatIf {
  /** As it was. */
  start: Moment;
  now: Moment;
  moved: ReadonlySet<Piece>;
}

const OUTSIDE = 3;
const STILL: Place = { x: 0, y: 0 };

export function beginWhatIf(moment: Moment): WhatIf {
  // Without a ball there are no passes to look at
  const start = { ...moment, ball: moment.ball ?? { x: 0, y: 0 } };
  return { start, now: start, moved: new Set() };
}

export const putBack = ({ start }: WhatIf): WhatIf => beginWhatIf(start);

/** Moves somebody or the ball there, or as near as the field allows. */
export function movePiece(
  whatIf: WhatIf,
  piece: Piece,
  to: Place,
  { field }: GameInfo,
): WhatIf {
  const hold = ({ x, y }: Place): Place => ({
    x: within(x, field.halfLength + OUTSIDE),
    y: within(y, field.halfWidth + OUTSIDE),
  });
  const { now } = whatIf;
  const moved = new Set(whatIf.moved).add(piece);
  if (piece === 'ball') {
    return { ...whatIf, moved, now: { ...now, ball: hold(to) } };
  }

  const isIt = (one: { trackId: number }) => one.trackId === piece;
  const place = hold(to);
  const person = now.people.find(isIt);
  if (person) {
    const hasBall = ballOwner(now, null)?.trackId === piece;
    return {
      ...whatIf,
      moved,
      now: {
        ...now,
        people: now.people.map((one) =>
          one === person ? { ...one, ...place, speed: STILL } : one,
        ),
        ball:
          hasBall && now.ball
            ? hold({
                x: now.ball.x + place.x - person.x,
                y: now.ball.y + place.y - person.y,
              })
            : now.ball,
      },
    };
  }

  const ring = now.lastSeen.find(isIt);
  if (!ring) return whatIf;
  const { trackId, role, isKeeper } = ring;
  const seen: Person = {
    ...place,
    trackId,
    role,
    isKeeper,
    number: null,
    speed: STILL,
  };
  return {
    ...whatIf,
    moved,
    now: {
      ...now,
      people: [...now.people, seen],
      lastSeen: now.lastSeen.filter((one) => one !== ring),
    },
  };
}

const within = (value: number, limit: number) =>
  Math.max(-limit, Math.min(limit, value));

/** The passes that are open, in a sentence. */
export function describePasses(moment: Moment, game: GameInfo): string {
  const owner = ballOwner(moment, null);
  if (!owner) return 'Nobody has the ball.';
  const open = passingLanes(moment, owner, game.field).filter(
    ({ isOpen }) => isOpen,
  );
  if (!open.length) return 'No pass is open.';
  const numbers = open.flatMap(({ to }) => to.number ?? []);
  const others = open.length - numbers.length;
  const to = [
    ...numbers.sort((a, b) => a - b).map(String),
    ...(others ? [`${others} without a number`] : []),
  ];
  const all =
    to.length > 1 ? `${to.slice(0, -1).join(', ')} and ${to.at(-1)}` : to[0];
  return open.length === 1
    ? `1 pass is open: to ${all}.`
    : `${open.length} passes are open: to ${all}.`;
}
