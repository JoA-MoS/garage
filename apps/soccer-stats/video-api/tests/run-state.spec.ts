import { Manifest, RunState, StepState } from '../src/entities';
import { nowReady, runState } from '../src/runs/run-state';

const { WAITING, READY, RUNNING, NEEDS_INPUT, DONE, REUSED, FAILED } =
  StepState;

describe('runState', () => {
  it.each<[RunState, StepState[]]>([
    [RunState.RUNNING, [READY]],
    [RunState.RUNNING, [RUNNING]],
    [RunState.RUNNING, [DONE, READY, WAITING]],
    [RunState.RUNNING, [NEEDS_INPUT, FAILED, READY]],
    [RunState.RUNNING, [NEEDS_INPUT, FAILED, RUNNING, WAITING]],
    [RunState.NEEDS_INPUT, [NEEDS_INPUT]],
    [RunState.NEEDS_INPUT, [DONE, NEEDS_INPUT, WAITING]],
    [RunState.NEEDS_INPUT, [FAILED, NEEDS_INPUT, WAITING]],
    [RunState.FAILED, [FAILED]],
    [RunState.FAILED, [DONE, REUSED, FAILED, WAITING]],
    [RunState.DONE, [DONE]],
    [RunState.DONE, [REUSED, DONE]],
  ])('is %s for %j', (expected, states) => {
    expect(runState(states.map((state) => ({ state })))).toBe(expected);
    expect(runState(states.reverse().map((state) => ({ state })))).toBe(
      expected,
    );
  });
});

describe('nowReady', () => {
  const manifest = {
    steps: [
      { id: 'a', needs: [] },
      { id: 'b', needs: [] },
      { id: 'both', needs: ['a', 'b'] },
    ],
  } as unknown as Manifest;

  it.each<[string[], StepState, StepState, StepState]>([
    [['both'], DONE, REUSED, WAITING],
    [[], DONE, RUNNING, WAITING],
    [[], DONE, FAILED, WAITING],
    [[], DONE, NEEDS_INPUT, WAITING],
    [[], DONE, DONE, RUNNING],
    [[], DONE, DONE, DONE],
  ])('is %j after %s and %s, for a step that is %s', (expected, a, b, both) => {
    const steps = [
      { stepId: 'a', state: a },
      { stepId: 'b', state: b },
      { stepId: 'both', state: both },
    ];

    expect(nowReady(manifest, steps).map(({ stepId }) => stepId)).toEqual(
      expected,
    );
  });
});
