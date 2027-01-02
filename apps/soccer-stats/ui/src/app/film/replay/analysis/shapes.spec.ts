import { aGame, aMoment, aPerson } from '../testing/a-moment';

import { OVERLAYS, shapesOf } from './shapes';
import type { Overlay } from './shapes';

const people = [
  aPerson({ x: 15, y: 0, number: 7 }),
  aPerson({ x: 20, y: 10 }),
  aPerson({ role: 'them', x: 34, y: 0, isKeeper: true, number: 1 }),
  aPerson({ role: 'them', x: 25, y: -9 }),
  aPerson({ role: 'them', x: 22, y: 12 }),
];
const moment = aMoment({ people, ball: { x: 15.5, y: 0 } });
const kinds = (on: Overlay[], changes = {}) => [
  ...new Set(
    shapesOf({ ...moment, ...changes }, aGame(), new Set(on), {
      owner: null,
      earlier: () => null,
    }).map(({ kind }) => kind),
  ),
];

describe('shapesOf', () => {
  it('marks only the ball’s owner when nothing is on', () => {
    expect(kinds([])).toEqual(['owner']);
  });

  it.each([
    ['numbers', 'number'],
    ['lanes', 'area'],
    ['shot', 'area'],
    ['space', 'space'],
    ['offside', 'line'],
  ] as const)('with %s on, adds only that', (overlay, kind) => {
    expect(kinds([overlay]).sort()).toEqual([kind, 'owner'].sort());
  });

  it('gives no number to who has none', () => {
    const shapes = shapesOf(moment, aGame(), new Set(['numbers']), {
      owner: null,
      earlier: () => null,
    });
    expect(
      shapes.flatMap((shape) => (shape.kind === 'number' ? shape.text : [])),
    ).toEqual(['7', '1']);
  });

  it('shows no lanes, shot or owner without a ball', () => {
    expect(kinds([...OVERLAYS], { ball: null })).toEqual([
      'space',
      'line',
      'number',
    ]);
  });

  it('is quick enough for each frame', () => {
    const many = Array.from({ length: 22 }, (_, i) =>
      aPerson({ role: i % 2 ? 'us' : 'them', x: i - 10, y: (i * 7) % 20 }),
    );
    const all = new Set(OVERLAYS);
    const start = performance.now();
    for (let i = 0; i < 50; i++) {
      shapesOf({ ...moment, people: many }, aGame(), all, {
        owner: null,
        earlier: () => null,
      });
    }
    expect((performance.now() - start) / 50).toBeLessThan(10);
  });
});
