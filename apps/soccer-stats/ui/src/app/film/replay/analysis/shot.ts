import { isPlayer } from '../moment';
import type { GameInfo, Moment, Place } from '../moment';

import type { Player } from './ball-owner';
import { alongWay, attackedEnd, distance } from './geometry';

export interface ShootingWindow {
  parts: { isOpen: boolean; area: Place[] }[];
  /** 0 to 1 */
  openShare: number;
}

const FURTHEST = 25;
const PARTS = 32;
const REACH = 0.5;
const KEEPER_REACH = 1.2;

/** How much of the goal the owner of the ball can see past the others. */
export function shootingWindow(
  { ball, people, lastSeen, time }: Moment,
  owner: Player,
  game: GameInfo,
): ShootingWindow | null {
  const end = attackedEnd(game, owner.role, time);
  if (!ball || !end) return null;
  const { halfLength, goalWidth } = game.field;
  const goal = { x: end * halfLength, y: 0 };
  if (distance(ball, goal) > FURTHEST || end * (goal.x - ball.x) < 1) {
    return null;
  }

  const blockers = people
    .filter((one) => isPlayer(one) && one.role !== owner.role)
    .map(({ x, y, isKeeper }) => ({
      x,
      y,
      isKeeper,
      reach: isKeeper ? KEEPER_REACH : REACH,
    }));
  // A keeper whom the camera doesn't show still guards the goal
  for (const { x, y, role, isKeeper } of lastSeen) {
    if (isKeeper && role !== owner.role) {
      blockers.push({ x, y, isKeeper, reach: KEEPER_REACH });
    }
  }
  if (!blockers.some(({ isKeeper }) => isKeeper)) {
    blockers.push({
      x: goal.x - end,
      y: 0,
      isKeeper: true,
      reach: KEEPER_REACH,
    });
  }

  const post = (part: number): Place => ({
    x: goal.x,
    y: goalWidth * (part / PARTS - 0.5),
  });
  const parts = Array.from({ length: PARTS }, (_, part) => {
    const middle = post(part + 0.5);
    const length = distance(ball, middle);
    return {
      isOpen: !blockers.some((blocker) => {
        const { along, beside } = alongWay(ball, middle, blocker);
        return along > 0.5 && along < length + 0.5 && beside < blocker.reach;
      }),
      area: [ball, post(part), post(part + 1)],
    };
  });
  return {
    parts,
    openShare: parts.filter(({ isOpen }) => isOpen).length / PARTS,
  };
}
