import { aMoment, aPerson } from '../testing/a-moment';

import { ballOwner } from './ball-owner';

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
