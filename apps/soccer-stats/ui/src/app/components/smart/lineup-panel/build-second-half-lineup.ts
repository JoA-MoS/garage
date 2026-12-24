import type { RosterPlayer as GqlRosterPlayer } from '@garage/soccer-stats/graphql-codegen';

import { getPlayerId, type QueuedLineupItem } from './types';

export interface LineupEntry {
  playerId?: string;
  externalPlayerName?: string;
  externalPlayerNumber?: string;
  position: string;
}

const entryId = (entry: LineupEntry) =>
  entry.playerId || entry.externalPlayerName || '';

type AssignmentPlayer = Extract<
  QueuedLineupItem,
  { type: 'assignment' }
>['player'];

const toEntry = (player: AssignmentPlayer, position: string): LineupEntry =>
  'oduserId' in player
    ? { playerId: player.oduserId, position }
    : {
        playerId: player.playerId || undefined,
        externalPlayerName: player.externalPlayerName || undefined,
        externalPlayerNumber: player.externalPlayerNumber || undefined,
        position,
      };

/**
 * The second-half lineup: who is on the field now, with the queued halftime
 * changes applied in order.
 *
 * Changes find their player by identity, never by position. Several players
 * can share a position code (two CMs in a 3-4-1), and everyone does when
 * positions aren't tracked, so matching on it would change the wrong player.
 */
export function buildSecondHalfLineup(
  onField: readonly GqlRosterPlayer[],
  queue: readonly QueuedLineupItem[],
): LineupEntry[] {
  let lineup = onField.flatMap((player) =>
    player.position ? [toEntry(player, player.position)] : [],
  );
  const find = (player: AssignmentPlayer) =>
    lineup.find((entry) => entryId(entry) === getPlayerId(player));

  for (const item of queue) {
    switch (item.type) {
      case 'assignment': {
        const entry = toEntry(item.player, item.position);
        const replaced = item.replacingPlayer && find(item.replacingPlayer);
        lineup = lineup.filter(
          (e) => e !== replaced && entryId(e) !== entryId(entry),
        );
        lineup.push(entry);
        break;
      }
      case 'position-change': {
        const entry = find(item.player);
        if (entry) entry.position = item.toPosition;
        break;
      }
      case 'swap': {
        const first = find(item.player1);
        const second = find(item.player2);
        if (first && second) {
          [first.position, second.position] = [second.position, first.position];
        }
        break;
      }
      case 'removal': {
        const removed = find(item.player);
        lineup = lineup.filter((e) => e !== removed);
        break;
      }
    }
  }

  return lineup;
}
