import type { GameInfo, Moment, Person, Place } from '../moment';

import { ballOwner } from './ball-owner';
import { passingLanes } from './lanes';
import { offsideLine } from './offside';
import type { Earlier } from './offside';
import { shootingWindow } from './shot';
import { spaceOf } from './space';
import type { Space } from './space';

export const OVERLAYS = [
  'numbers',
  'lanes',
  'shot',
  'space',
  'offside',
] as const;
export type Overlay = (typeof OVERLAYS)[number];

/** What to draw, on the film and on the map alike. Places are in metres. */
export type Shape =
  | { kind: 'space'; space: Space }
  | { kind: 'area'; points: Place[]; tone: 'open' | 'blocked'; isLane: boolean }
  | { kind: 'line'; points: Place[]; isSure: boolean }
  | { kind: 'owner'; at: Place }
  | {
      kind: 'number';
      at: Place;
      text: string;
      role: Person['role'];
      isKeeper: boolean;
    };

/** The overlay that a shape is a part of. Null if it is always there. */
export function overlayOf(shape: Shape): Overlay | null {
  switch (shape.kind) {
    case 'area':
      return shape.isLane ? 'lanes' : 'shot';
    case 'line':
      return 'offside';
    case 'number':
      return 'numbers';
    case 'space':
      return 'space';
    case 'owner':
      return null;
  }
}

/** What was there before this moment. */
export interface Memory {
  /** The track of who had the ball. */
  owner: number | null;
  earlier: Earlier;
}

/** In the order to draw them in: the first lies below. */
export function shapesOf(
  moment: Moment,
  game: GameInfo,
  on: ReadonlySet<Overlay>,
  memory: Memory,
): Shape[] {
  const shapes: Shape[] = [];
  const owner = ballOwner(moment, memory.owner);

  const space = on.has('space') && spaceOf(moment, game);
  if (space) shapes.push({ kind: 'space', space });

  if (owner && on.has('lanes')) {
    for (const { area, isOpen } of passingLanes(moment, owner, game.field)) {
      shapes.push({
        kind: 'area',
        points: area,
        tone: isOpen ? 'open' : 'blocked',
        isLane: true,
      });
    }
  }
  if (owner && on.has('shot')) {
    for (const part of shootingWindow(moment, owner, game)?.parts ?? []) {
      shapes.push({
        kind: 'area',
        points: part.area,
        tone: part.isOpen ? 'open' : 'blocked',
        isLane: false,
      });
    }
  }

  const line = on.has('offside') && offsideLine(moment, game, memory.earlier);
  if (line) {
    const { halfWidth } = game.field;
    shapes.push({
      kind: 'line',
      points: [
        { x: line.x, y: -halfWidth },
        { x: line.x, y: halfWidth },
      ],
      isSure: line.isSure,
    });
  }

  if (owner) shapes.push({ kind: 'owner', at: owner });
  if (on.has('numbers')) {
    for (const { x, y, number, role, isKeeper } of moment.people) {
      if (number === null) continue;
      const at = { x, y };
      shapes.push({ kind: 'number', at, text: `${number}`, role, isKeeper });
    }
  }
  return shapes;
}
