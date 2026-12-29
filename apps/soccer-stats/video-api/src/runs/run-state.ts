import { Manifest, RunState, StepRun, StepState } from '../entities';

/** What its steps make of a run. Not to be asked of a cancelled one, which stays so. */
export function runState(steps: Pick<StepRun, 'state'>[]): RunState {
  const has = (...states: StepState[]) =>
    steps.some(({ state }) => states.includes(state));

  if (has(StepState.READY, StepState.RUNNING)) return RunState.RUNNING;
  if (has(StepState.NEEDS_INPUT)) return RunState.NEEDS_INPUT;
  if (has(StepState.FAILED)) return RunState.FAILED;
  return RunState.DONE;
}

/** The waiting steps whose `needs` have all been met. */
export function nowReady<T extends Pick<StepRun, 'stepId' | 'state'>>(
  manifest: Manifest,
  steps: T[],
): T[] {
  const met = new Set(
    steps
      .filter(({ state }) => [StepState.DONE, StepState.REUSED].includes(state))
      .map(({ stepId }) => stepId),
  );
  const needs = new Map(manifest.steps.map((step) => [step.id, step.needs]));
  return steps.filter(
    ({ stepId, state }) =>
      state === StepState.WAITING &&
      needs.get(stepId)?.every((need) => met.has(need)),
  );
}
