import { describe, expect, it } from 'vitest';

import { layOut } from './graph-layout';

const step = (stepId: string, ...needs: string[]) => ({ stepId, needs });

describe('the layout of the steps', () => {
  it('puts a step after all that it needs', () => {
    expect(
      layOut([
        step('film'),
        step('sound'),
        step('field', 'film'),
        step('halves', 'sound', 'field'),
        step('ball', 'film'),
      ]).columns,
    ).toEqual([['film', 'sound'], ['field', 'ball'], ['halves']]);
  });

  it('leaves out a line that only repeats a longer way', () => {
    expect(
      layOut([step('a'), step('b', 'a'), step('c', 'a', 'b')]).lines,
    ).toEqual([
      ['a', 'b'],
      ['b', 'c'],
    ]);
  });

  it('leaves it out also over several steps', () => {
    expect(
      layOut([step('a'), step('b', 'a'), step('c', 'b'), step('d', 'a', 'c')])
        .lines,
    ).not.toContainEqual(['a', 'd']);
  });

  it('ignores a need that is no step', () => {
    expect(layOut([step('a', 'gone')])).toEqual({
      columns: [['a']],
      lines: [],
    });
  });

  it('does not need the steps in order', () => {
    expect(layOut([step('b', 'a'), step('a')]).columns).toEqual([['a'], ['b']]);
  });

  it('draws nothing of nothing', () => {
    expect(layOut([])).toEqual({ columns: [], lines: [] });
  });
});
