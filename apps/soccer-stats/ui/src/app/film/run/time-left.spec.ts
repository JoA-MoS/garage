import { describe, expect, it } from 'vitest';

import type { FilmStep } from '../film-operations';

import { timeLeft } from './time-left';

const running = (
  expectedSeconds: number | null,
  done?: number,
  total: number | null = 100,
): Pick<FilmStep, 'state' | 'progress' | 'expectedSeconds'> => ({
  state: 'RUNNING',
  expectedSeconds,
  progress:
    done === undefined
      ? null
      : { __typename: 'StepProgress', done, total, note: '' },
});

describe('timeLeft', () => {
  it.each([
    [600, 50, 'about 5 min left'],
    [600, 49, 'about 6 min left'],
    [600, 0, 'about 10 min left'],
    [600, 90, 'about 1 min left'],
    [600, 91, 'less than a minute left'],
    [600, 100, 'less than a minute left'],
    [600, 130, 'less than a minute left'],
    [0, 50, 'less than a minute left'],
  ])('of %s s, %s%% done: %s', (expected, done, text) => {
    expect(timeLeft(running(expected, done))).toBe(text);
  });

  it('says what is usual when it does not know how much is done', () => {
    expect(timeLeft(running(290))).toBe('usually about 5 min');
    expect(timeLeft(running(290, 40, null))).toBe('usually about 5 min');
    expect(timeLeft(running(290, 0, 0))).toBe('usually about 5 min');
    expect(timeLeft(running(20))).toBe('usually less than a minute');
  });

  it('says nothing without an expected time', () => {
    expect(timeLeft(running(null, 50))).toBeNull();
  });

  it.each([
    'WAITING',
    'READY',
    'NEEDS_INPUT',
    'DONE',
    'REUSED',
    'FAILED',
    'CANCELLED',
  ] as const)('says nothing of a step that is %s', (state) => {
    expect(timeLeft({ ...running(600, 50), state })).toBeNull();
  });
});
