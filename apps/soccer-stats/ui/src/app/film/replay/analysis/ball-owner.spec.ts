import { aMoment, aPerson } from '../testing/a-moment';

import { ballOwner, ownerBefore } from './ball-owner';

const ball = { x: 0, y: 0 };
const at = (x: number, trackId: number, changes = {}) =>
  aPerson({ x, trackId, ...changes });
const ownerOf = (people: ReturnType<typeof at>[], before: number | null) =>
  ballOwner(aMoment({ ball, people }), before)?.trackId ?? null;

describe('the ball’s owner', () => {
  it('is the nearest of both teams, up to 2.5 m away', () => {
    expect(ownerOf([at(2, 1), at(-1.5, 2, { role: 'them' })], null)).toBe(2);
    expect(ownerOf([at(2.5, 1)], null)).toBe(1);
    expect(ownerOf([at(2.51, 1)], null)).toBeNull();
  });

  it('is never an official, or somebody of no known team', () => {
    const others = [
      at(0.1, 1, { role: 'official' }),
      at(0.2, 2, { role: 'unknown' }),
    ];
    expect(ownerOf([...others, at(2, 3)], null)).toBe(3);
  });

  it('changes only when another is clearly nearer', () => {
    expect(ownerOf([at(0.5, 1), at(1.49, 2)], 2)).toBe(2);
    expect(ownerOf([at(0.5, 1), at(1.5, 2)], 2)).toBe(1);
    expect(ownerOf([at(2.4, 1), at(2.6, 2)], 2)).toBe(1);
  });

  it('is nobody without a ball', () => {
    expect(ballOwner(aMoment({ people: [at(0, 1)] }), 1)).toBeNull();
  });
});

describe('who had the ball before', () => {
  const near = (first: number, second: number) =>
    aMoment({ ball, people: [at(first, 1), at(second, 2)] });

  it('is who got it first, for as long as it is close', () => {
    const earlier = (back: number) =>
      back > 20 ? near(2, 0.5) : near(0.5, 1.2);
    expect(ownerBefore(earlier)).toBe(2);
    expect(ownerBefore((back) => (back > 20 ? null : near(0.5, 1.2)))).toBe(1);
  });

  it('is nobody after the ball was loose', () => {
    const earlier = (back: number) =>
      back === 1 ? near(5, 6) : near(0.5, 1.2);
    expect(ownerBefore(earlier)).toBeNull();
    expect(ownerBefore(() => null)).toBeNull();
  });
});
