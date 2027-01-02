import type { LastSeen, Person } from '../moment';
import { aGame, aLastSeen, aMoment, aPerson } from '../testing/a-moment';

import type { Player } from './ball-owner';
import { shootingWindow } from './shot';

const shot = (
  ball: { x: number; y: number },
  {
    others = [] as Partial<Person>[],
    lastSeen = [] as LastSeen[],
    role = 'us' as 'us' | 'them',
    time = 0,
    game = aGame(),
  } = {},
) => {
  const owner = aPerson({ ...ball, role }) as Player;
  const people = [owner, ...others.map(aPerson)];
  return shootingWindow(aMoment({ ball, people, lastSeen, time }), owner, game);
};
/** Out of the way, so that none is assumed. */
const keeperAway = { role: 'them', isKeeper: true, x: 0, y: 20 } as const;

describe('the shooting window', () => {
  it('is there up to 25 m from the goal', () => {
    expect(shot({ x: 10, y: 0 })).not.toBeNull();
    expect(shot({ x: 9.9, y: 0 })).toBeNull();
    expect(shot({ x: 34, y: 0 })).not.toBeNull();
    expect(shot({ x: 34.1, y: 0 })).toBeNull();
  });

  it('is at the goal that the side attacks at that time', () => {
    const goalOf = (found: ReturnType<typeof shot>) =>
      found?.parts[0].area[1].x;
    expect(goalOf(shot({ x: 20, y: 0 }))).toBe(35);
    expect(goalOf(shot({ x: -20, y: 0 }, { role: 'them' }))).toBe(-35);
    expect(goalOf(shot({ x: -20, y: 0 }, { time: 2000 }))).toBe(-35);
    expect(shot({ x: -20, y: 0 })).toBeNull();
    const game = aGame({ attack: { us: [], them: [] } });
    expect(shot({ x: 20, y: 0 }, { game })).toBeNull();
  });

  it('covers the whole goal in 32 parts', () => {
    const found = shot({ x: 20, y: 0 }, { others: [keeperAway] });
    expect(found?.parts).toHaveLength(32);
    expect(found?.parts[0].area[1].y).toBe(-3);
    expect(found?.parts[31].area[2].y).toBe(3);
    expect(found?.openShare).toBe(1);
  });

  it('is smaller behind an opponent, and smaller still behind a keeper', () => {
    const behind = (changes: Partial<Person>) =>
      shot(
        { x: 20, y: 0 },
        { others: [keeperAway, { role: 'them', x: 30, y: 0, ...changes }] },
      )?.openShare ?? 0;
    // 10 of 15 m on the way: 0.5 m there hides 0.75 m of each side of the goal
    expect(behind({})).toBe(0.75);
    expect(behind({ isKeeper: true })).toBeLessThan(0.45);
    expect(behind({ role: 'us' })).toBe(1);
    expect(behind({ role: 'official' })).toBe(1);
  });

  it('counts a keeper whom the camera no longer shows', () => {
    const keeper = aLastSeen({ isKeeper: true, x: 34, y: 2.5 });
    const parts = shot({ x: 20, y: 0 }, { lastSeen: [keeper] })?.parts;
    expect(parts?.[16].isOpen).toBe(true);
    expect(parts?.[30].isOpen).toBe(false);
  });

  it('assumes a keeper in the middle if none is known', () => {
    const parts = shot({ x: 20, y: 0 })?.parts;
    expect(parts?.[16].isOpen).toBe(false);
    expect(parts?.[30].isOpen).toBe(true);
  });
});
