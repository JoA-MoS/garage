import { describe, expect, it } from 'vitest';

import type { RosterPlayer } from '@garage/soccer-stats/graphql-codegen';

import { buildSecondHalfLineup } from './build-second-half-lineup';
import { FIELD_SENTINEL_POSITION, type QueuedLineupItem } from './types';

const player = (id: string, position: string | null = null) =>
  ({ gameEventId: `e-${id}`, playerId: id, position }) as RosterPlayer;

const result = (onField: RosterPlayer[], queue: object[]) =>
  buildSecondHalfLineup(
    onField,
    queue.map((item, i) => ({ id: `${i}`, ...item })) as QueuedLineupItem[],
  )
    .map((e) => `${e.playerId}:${e.position}`)
    .sort();

describe('buildSecondHalfLineup', () => {
  const [a, b, c] = [player('a', 'GK'), player('b', 'CM'), player('c', 'CM')];

  it('keeps the current lineup when nothing is queued', () => {
    expect(result([a, b, c], [])).toEqual(['a:GK', 'b:CM', 'c:CM']);
  });

  it('replaces and removes the chosen player among several at a position', () => {
    expect(
      result(
        [a, b, c],
        [
          {
            type: 'assignment',
            position: 'CM',
            player: player('d'),
            playerSource: 'bench',
            replacingPlayer: c,
          },
        ],
      ),
    ).toEqual(['a:GK', 'b:CM', 'd:CM']);
    expect(
      result([a, b, c], [{ type: 'removal', player: c, position: 'CM' }]),
    ).toEqual(['a:GK', 'b:CM']);
  });

  it('adds a player without dropping anyone when positions are not tracked', () => {
    expect(
      result(
        [
          player('a', FIELD_SENTINEL_POSITION),
          player('b', FIELD_SENTINEL_POSITION),
        ],
        [
          {
            type: 'assignment',
            position: FIELD_SENTINEL_POSITION,
            player: player('d'),
            playerSource: 'bench',
          },
        ],
      ),
    ).toEqual(['a:FIELD', 'b:FIELD', 'd:FIELD']);
  });

  it('swaps the chosen players', () => {
    expect(
      result(
        [a, b, c],
        [
          {
            type: 'swap',
            player1: a,
            player1Position: 'GK',
            player2: c,
            player2Position: 'CM',
          },
        ],
      ),
    ).toEqual(['a:CM', 'b:CM', 'c:GK']);
  });

  it('lists a player once when they are assigned twice', () => {
    const assign = (position: string) => ({
      type: 'assignment',
      position,
      player: player('d'),
      playerSource: 'bench',
    });
    expect(result([a], [assign('CM'), assign('ST')])).toEqual(['a:GK', 'd:ST']);
  });
});
