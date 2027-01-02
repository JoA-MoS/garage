import { isPlayer } from '../moment';
import type { Moment, Person, Side } from '../moment';

import { distance } from './geometry';

export type Player = Person & { role: Side };

/** Frames after which it no longer matters who had the ball. */
const MEMORY = 30;
const REACH = 2.5;
/** How much nearer another must be to take the ball over. */
const CLEARLY = 1;

/** Who has the ball. `before`: the track of who had it a moment ago. */
export function ballOwner(
  { ball, people }: Moment,
  before: number | null,
): Player | null {
  if (!ball) return null;
  const inReach = people
    .filter(isPlayer)
    .map((player) => ({ player, away: distance(player, ball) }))
    .filter(({ away }) => away <= REACH)
    .sort((a, b) => a.away - b.away);
  if (!inReach.length) return null;
  const last = inReach.find(({ player }) => player.trackId === before);
  const keeps = last && last.away < inReach[0].away + CLEARLY;
  return (keeps ? last : inReach[0]).player;
}

/**
 * The track of who had the ball a frame ago. Worked out from the frames before,
 * so that a moment looks the same whether the film played or jumped there.
 */
export function ownerBefore(
  earlier: (framesBack: number) => Moment | null,
): number | null {
  let owner: number | null = null;
  for (let back = MEMORY; back >= 1; back--) {
    const moment = earlier(back);
    owner = (moment && ballOwner(moment, owner)?.trackId) ?? null;
  }
  return owner;
}
