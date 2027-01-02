import type { Person } from '../moment';
import { aGame, aMoment, aPerson } from '../testing/a-moment';

import type { Player } from './ball-owner';
import { passingLanes } from './lanes';

const owner = aPerson({ x: -5, y: 0 }) as Player;
const lanes = (...others: Partial<Person>[]) =>
  passingLanes(
    aMoment({ people: [owner, ...others.map(aPerson)] }),
    owner,
    aGame().field,
  );

describe('passing lanes', () => {
  it.each([
    [2.9, 0],
    [3, 1],
    [40, 1],
    [40.1, 0],
  ])('a teammate %d m away has %d', (away, count) => {
    expect(lanes({ x: -5 + away })).toHaveLength(count);
  });

  it('go to teammates on the field or close to it', () => {
    expect(lanes({ x: 0, y: 28 })).toHaveLength(1);
    expect(lanes({ x: 0, y: 28.1 })).toHaveLength(0);
    expect(
      lanes({ role: 'them' }, { role: 'official' }, { role: 'unknown' }),
    ).toHaveLength(0);
  });

  it.each([
    // An opponent 10 m along reaches 1.2 + 1.2 m
    ['beside it, in reach', { x: 5, y: 2.39 }, false],
    ['beside it, too far', { x: 5, y: 2.41 }, true],
    ['beside it, on the other side', { x: 5, y: -2.39 }, false],
    ['behind the owner', { x: -5.5, y: 0 }, true],
    ['just before the owner', { x: -4.4, y: 0 }, false],
    ['just behind the teammate', { x: 15.9, y: 0 }, false],
    ['further behind the teammate', { x: 16.1, y: 0 }, true],
  ])('with an opponent %s', (_where, place, isOpen) => {
    const [lane] = lanes({ x: 15 }, { role: 'them', ...place });
    expect(lane.isOpen).toBe(isOpen);
  });

  it('are blocked by opponents only', () => {
    const [lane] = lanes({ x: 15 }, { role: 'official', x: 5 });
    expect(lane.isOpen).toBe(true);
  });

  it('get wider on their way', () => {
    const [{ area }] = lanes({ x: 15 }); // 20 m long
    expect(area.map(({ x, y }) => [x, Number(y.toFixed(3))])).toEqual([
      [-5, 0.4],
      [15, 1.6],
      [15, -1.6],
      [-5, -0.4],
    ]);
  });
});
