import type { Moment } from '../moment';
import { aGame, aLastSeen, aMoment, aPerson } from '../testing/a-moment';

import { spaceOf } from './space';

const ours = aPerson({ x: -10.5, y: 0.5 });
const theirs = aPerson({ role: 'them', x: 9.5, y: 0.5 });
const shareAt = (moment: Partial<Moment>, x: number) => {
  const space = spaceOf(aMoment(moment), aGame());
  if (!space) throw new Error('none');
  return space.us[24 * space.columns + Math.floor(x + 35)];
};

describe('space', () => {
  it('has a square for each square metre of the field', () => {
    const space = spaceOf(aMoment({ people: [ours, theirs] }), aGame());
    expect(space).toMatchObject({ columns: 70, rows: 50 });
    expect(space?.us).toHaveLength(3500);
  });

  it('belongs to who is nearer', () => {
    const people = [ours, theirs];
    expect(shareAt({ people }, -0.5)).toBeCloseTo(0.5);
    expect(shareAt({ people }, -10.5)).toBeGreaterThan(0.99);
    expect(shareAt({ people }, 9.5)).toBeLessThan(0.01);
    // 1 m from the middle: 2 m nearer
    expect(shareAt({ people }, -1.5)).toBeCloseTo(
      1 / (1 + Math.exp(-2 / 2.25)),
    );
  });

  it('counts players from where they will be in 0.7 s', () => {
    const people = [{ ...ours, speed: { x: 10 / 0.7, y: 0 } }, theirs];
    expect(shareAt({ people }, 4.5)).toBeCloseTo(0.5);
  });

  it('counts players off camera for less, but never for much less', () => {
    const shareWith = (secondsAgo: number) =>
      shareAt(
        {
          people: [ours],
          lastSeen: [aLastSeen({ x: 9.5, y: 0.5, secondsAgo })],
        },
        -0.5,
      );
    expect(shareWith(0)).toBeCloseTo(0.5);
    expect(shareWith(20)).toBeCloseTo(1 / (1 + Math.exp(-3 / 2.25)));
    expect(shareWith(50)).toBeCloseTo(1 / (1 + Math.exp(-7.5 / 2.25)));
    expect(shareWith(500)).toBe(shareWith(50));
  });

  it('is unknown if a team has nobody', () => {
    const people = [ours, aPerson({ role: 'unknown' })];
    expect(spaceOf(aMoment({ people }), aGame())).toBeNull();
  });
});
