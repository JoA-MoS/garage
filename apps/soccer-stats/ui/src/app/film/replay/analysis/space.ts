import { isPlayer } from '../moment';
import type { GameInfo, Moment, Place } from '../moment';

/** Who could be first on each square metre of the field. */
export interface Space {
  columns: number;
  rows: number;
  /** Our share of each square, 0 to 1. Row after row, from the top left. */
  us: Float32Array;
}

const AHEAD_S = 0.7;
/** Metres between a clear and an even square. */
const SOFTNESS = 2.25;

export function spaceOf(
  { people, lastSeen }: Moment,
  { field }: GameInfo,
): Space | null {
  const reach: Record<'us' | 'them', (Place & { behind: number })[]> = {
    us: [],
    them: [],
  };
  for (const person of people) {
    if (!isPlayer(person)) continue;
    const { x, y, speed } = person;
    reach[person.role].push({
      x: x + speed.x * AHEAD_S,
      y: y + speed.y * AHEAD_S,
      behind: 0,
    });
  }
  // The longer ago they were seen, the less their place says
  for (const { x, y, role, secondsAgo } of lastSeen) {
    reach[role].push({ x, y, behind: 5 * Math.min(1.5, 0.03 * secondsAgo) });
  }
  if (!reach.us.length || !reach.them.length) return null;

  const columns = Math.round(2 * field.halfLength);
  const rows = Math.round(2 * field.halfWidth);
  const us = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = column + 0.5 - field.halfLength;
      const y = field.halfWidth - row - 0.5;
      const ahead = nearest(reach.them, x, y) - nearest(reach.us, x, y);
      us[row * columns + column] = 1 / (1 + Math.exp(-ahead / SOFTNESS));
    }
  }
  return { columns, rows, us };
}

function nearest(
  players: (Place & { behind: number })[],
  x: number,
  y: number,
): number {
  let best = Infinity;
  for (const player of players) {
    const dx = x - player.x;
    const dy = y - player.y;
    const away = Math.sqrt(dx * dx + dy * dy) + player.behind;
    if (away < best) best = away;
  }
  return best;
}
