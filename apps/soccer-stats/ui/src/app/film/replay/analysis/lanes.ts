import { isPlayer } from '../moment';
import type { FieldSize, Moment, Person, Place } from '../moment';

import type { Player } from './ball-owner';
import { alongWay, distance, isWithin } from './geometry';

export interface Lane {
  to: Person;
  isOpen: boolean;
  area: Place[];
}

const SHORTEST = 3;
const LONGEST = 40;
const OUTSIDE = 3;

/** From the ball's owner to each teammate who could get a pass. */
export function passingLanes(
  { people }: Moment,
  owner: Player,
  field: FieldSize,
): Lane[] {
  const players = people.filter(isPlayer);
  const opponents = players.filter(({ role }) => role !== owner.role);
  return players
    .filter(
      (one) =>
        one.role === owner.role &&
        one.trackId !== owner.trackId &&
        isWithin(one, field, OUTSIDE),
    )
    .map((to) => ({ to, length: distance(owner, to) }))
    .filter(({ length }) => length >= SHORTEST && length <= LONGEST)
    .map(({ to, length }) => ({
      to,
      isOpen: !opponents.some((opponent) => {
        const { along, beside } = alongWay(owner, to, opponent);
        // The longer the ball is on its way, the further they can come
        return along > 0.5 && along < length + 1 && beside < 1.2 + 0.12 * along;
      }),
      area: laneArea(owner, to, 0.4, 0.6 + 0.05 * length),
    }));
}

/** Widths are to each side. */
function laneArea(
  from: Place,
  to: Place,
  widthFrom: number,
  widthTo: number,
): Place[] {
  const length = distance(from, to);
  const nx = -(to.y - from.y) / length;
  const ny = (to.x - from.x) / length;
  const beside = ({ x, y }: Place, by: number) => ({
    x: x + nx * by,
    y: y + ny * by,
  });
  return [
    beside(from, widthFrom),
    beside(to, widthTo),
    beside(to, -widthTo),
    beside(from, -widthFrom),
  ];
}
