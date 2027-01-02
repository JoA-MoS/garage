import { isPlayer } from '../moment';
import type { Moment, Person, Side } from '../moment';

import { distance } from './geometry';

export type Player = Person & { role: Side };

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
