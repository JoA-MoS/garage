import { describe, expect, it } from 'vitest';

import {
  getGameStatusLabel,
  groupGames,
  isLiveGameStatus,
  type ListableGame,
} from './game-list';

const NOW = Date.parse('2026-10-10T15:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const at = (hours: number) => new Date(NOW + hours * HOUR).toISOString();

const game = (
  id: string,
  status: string,
  scheduledStart: string | null,
  createdAt = at(-1000),
): ListableGame & { id: string } => ({ id, status, scheduledStart, createdAt });

const ids = (games: { id: string }[]) => games.map((g) => g.id);

describe('groupGames', () => {
  it('treats every in-play status as live, newest first', () => {
    const { live, upcoming, past } = groupGames(
      [
        game('old', 'FIRST_HALF', at(-100)),
        game('half', 'HALFTIME', at(-1)),
        game('second', 'SECOND_HALF', at(-2)),
        game('legacy', 'IN_PROGRESS', at(-3)),
      ],
      NOW,
    );
    expect(ids(live)).toEqual(['half', 'second', 'legacy', 'old']);
    expect(upcoming).toEqual([]);
    expect(past).toEqual([]);
  });

  it('puts the next game first and the most recent past game first', () => {
    const { upcoming, past } = groupGames(
      [
        game('p1', 'COMPLETED', at(-300)),
        game('u2', 'SCHEDULED', at(200)),
        game('p2', 'COMPLETED', at(-30)),
        game('u1', 'SCHEDULED', at(2)),
        game('cancelled', 'CANCELLED', at(-100)),
      ],
      NOW,
    );
    expect(ids(upcoming)).toEqual(['u1', 'u2']);
    expect(ids(past)).toEqual(['p2', 'cancelled', 'p1']);
  });

  it('keeps a late kickoff upcoming but moves never-played games to past', () => {
    const { upcoming, past } = groupGames(
      [
        game('never-played', 'SCHEDULED', at(-13)),
        game('late', 'SCHEDULED', at(-11)),
      ],
      NOW,
    );
    expect(ids(upcoming)).toEqual(['late']);
    expect(ids(past)).toEqual(['never-played']);
  });

  it('puts a just-created undated game first and older undated games last', () => {
    const { upcoming, past } = groupGames(
      [
        game('undated-old', 'SCHEDULED', null, at(-500)),
        game('dated', 'SCHEDULED', at(24)),
        game('undated-older', 'SCHEDULED', null, at(-900)),
        game('undated-new', 'SCHEDULED', null, at(-1)),
      ],
      NOW,
    );
    expect(ids(upcoming)).toEqual([
      'undated-new',
      'dated',
      'undated-old',
      'undated-older',
    ]);
    expect(past).toEqual([]);
  });

  it('falls back to the creation date for completed games with no start', () => {
    const { past } = groupGames(
      [
        game('older', 'COMPLETED', at(-50)),
        game('undated', 'COMPLETED', null, at(-10)),
      ],
      NOW,
    );
    expect(ids(past)).toEqual(['undated', 'older']);
  });

  it('does not reorder the array it is given', () => {
    const games = [
      game('b', 'SCHEDULED', at(5)),
      game('a', 'SCHEDULED', at(1)),
    ];
    groupGames(games, NOW);
    expect(ids(games)).toEqual(['b', 'a']);
  });
});

describe('game status helpers', () => {
  it('knows which statuses are live', () => {
    expect(isLiveGameStatus('HALFTIME')).toBe(true);
    expect(isLiveGameStatus('COMPLETED')).toBe(false);
    expect(isLiveGameStatus(undefined)).toBe(false);
  });

  it('labels statuses for display', () => {
    expect(getGameStatusLabel('FIRST_HALF')).toBe('1st half');
    expect(getGameStatusLabel('SOME_NEW_ONE')).toBe('SOME NEW ONE');
  });
});
