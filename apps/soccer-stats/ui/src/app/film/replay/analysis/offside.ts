import { isPlayer, otherSide } from '../moment';
import type { GameInfo, Moment, Place, Side } from '../moment';

import { ballOwner } from './ball-owner';
import { attackedEnd, distance, isInPicture, isWithin } from './geometry';

/** A place, and not a call: who takes part in play isn't judged. */
export interface OffsideLine {
  x: number;
  by: 'defender' | 'ball' | 'halfway';
  isSure: boolean;
}

/** The moment that many frames ago, if it is there. */
export type Earlier = (framesBack: number) => Moment | null;

type Defender = Place & { isKeeper: boolean; isSeen: boolean };

/** Frames for which a defender who is hidden for a moment still counts. */
const HIDDEN_FRAMES = 15;
/** Frames for which the team that had the ball is the one that attacks. */
const ATTACK_FRAMES = 90;
const OUTSIDE = 1.5;
const SAME_PLAYER = 1.5;
/** Of the ground behind the line, out of the picture. */
const TOO_MUCH_HIDDEN = 0.25;

export function offsideLine(
  moment: Moment,
  game: GameInfo,
  earlier: Earlier,
): OffsideLine | null {
  const attackers = attackingSide(moment, game, earlier);
  const end = attackers && attackedEnd(game, attackers, moment.time);
  if (!end) return null;

  const { halfLength } = game.field;
  const goalMouth = { x: end * (halfLength - 3), y: 0 };
  const defenders = defendersOf(moment, game, otherSide(attackers), earlier);
  const isKeeperKnown = defenders.some(({ isKeeper }) => isKeeper);
  const isGoalSeen = isInPicture(moment, goalMouth);
  // Nobody is known as the keeper. If the picture shows the goal, they are
  // among the defenders by another name; if not, they are likely on the line.
  if (!isKeeperKnown && !isGoalSeen) {
    defenders.push({
      x: end * halfLength,
      y: 0,
      isKeeper: true,
      isSeen: false,
    });
  }
  if (defenders.length < 3) return null;

  const second = defenders.sort((a, b) => end * (b.x - a.x))[1];
  const atDefender = end * second.x;
  const atBall = moment.ball ? end * moment.ball.x : -Infinity;
  const depth = Math.max(0, atDefender, atBall);
  const by =
    depth === 0 ? 'halfway' : atBall > atDefender ? 'ball' : 'defender';
  return {
    x: depth === 0 ? 0 : end * depth,
    by,
    isSure:
      by !== 'defender' ||
      (second.isSeen &&
        (isKeeperKnown || !isGoalSeen) &&
        hiddenShare(moment, game, end, depth) < TOO_MUCH_HIDDEN),
  };
}

/** Who has the ball or had it last, else whose goal is furthest from play. */
function attackingSide(
  moment: Moment,
  game: GameInfo,
  earlier: Earlier,
): Side | null {
  const now = ballOwner(moment, null);
  if (now) return now.role;
  for (let back = 1; back <= ATTACK_FRAMES; back++) {
    const before = earlier(back);
    const owner = before && ballOwner(before, null);
    if (owner) return owner.role;
  }
  const all = moment.people
    .filter(isPlayer)
    .map(({ x }) => x)
    .sort((a, b) => a - b);
  if (!all.length) return null;
  const playIsAt = Math.sign(all[Math.floor(all.length / 2)]);
  return playIsAt === attackedEnd(game, 'us', moment.time) ? 'us' : 'them';
}

function defendersOf(
  moment: Moment,
  { field }: GameInfo,
  side: Side,
  earlier: Earlier,
): Defender[] {
  const defends = (one: Place & { role: string }) =>
    one.role === side && isWithin(one, field, OUTSIDE);
  const defenders: Defender[] = moment.people
    .filter(defends)
    .map(({ x, y, isKeeper }) => ({ x, y, isKeeper, isSeen: true }));
  const addHidden = ({ x, y, isKeeper }: Omit<Defender, 'isSeen'>) => {
    const isThere = defenders.some(
      (one) =>
        (isKeeper && one.isKeeper) || distance(one, { x, y }) < SAME_PLAYER,
    );
    if (!isThere) defenders.push({ x, y, isKeeper, isSeen: false });
  };

  const known = new Set(moment.people.map(({ trackId }) => trackId));
  for (let back = 1; back <= HIDDEN_FRAMES; back++) {
    for (const person of earlier(back)?.people ?? []) {
      if (known.has(person.trackId) || !defends(person)) continue;
      known.add(person.trackId);
      addHidden(person);
    }
  }
  moment.lastSeen.filter(defends).forEach(addHidden);
  return defenders;
}

/** How much of the ground behind the line the picture doesn't show, 0 to 1. */
function hiddenShare(
  moment: Moment,
  { field: { halfLength, halfWidth } }: GameInfo,
  end: 1 | -1,
  depth: number,
): number {
  let all = 0;
  let hidden = 0;
  for (let x = depth + 1; x < halfLength; x += 2) {
    for (let y = 1 - halfWidth; y < halfWidth; y += 3) {
      all++;
      if (!isInPicture(moment, { x: end * x, y })) hidden++;
    }
  }
  return all ? hidden / all : 0;
}
