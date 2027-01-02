import type { EntityManager } from 'typeorm';

import { Run, StepRun, StepState } from '../entities';

/** How many of the latest results count. */
const LATEST = 3;
/** The worker makes every film so. */
const FRAMES_A_MINUTE = 30 * 60;

/** The step that says how long the film is. */
const MEASURED_BY = 'prepare';

/** A step of the pipeline, in one version. */
export const timingKey = (stepId: string, version: number): string =>
  `${stepId} ${version}`;

/** Of the film of a run with these steps, or null as long as that is unknown. */
export function filmMinutes(steps: StepRun[]): number | null {
  const measured = steps.find(
    ({ stepId, state }) =>
      stepId === MEASURED_BY &&
      [StepState.DONE, StepState.REUSED].includes(state),
  );
  const frames = measured?.measurements?.['frames'];
  return frames && frames > 0 ? frames / FRAMES_A_MINUTE : null;
}

/** By `timingKey`: the seconds that a step usually takes for a minute of film. */
export async function secondsPerMinute(
  manager: EntityManager,
  keys: string[],
): Promise<Map<string, number>> {
  const table = (entity: typeof Run | typeof StepRun) =>
    manager.getRepository(entity).metadata.tablePath;
  const found: { key: string; pace: number }[] = await manager.query(
    `WITH ended AS (
       SELECT about.key, step."finishedAt",
         extract(epoch FROM step."finishedAt" - step."startedAt")
           * ${FRAMES_A_MINUTE} / film.frames AS pace
       FROM ${table(StepRun)} step
       JOIN ${table(Run)} run ON run.id = step."runId"
       JOIN LATERAL (
         SELECT (measurements->>'frames')::double precision AS frames
         FROM ${table(StepRun)}
         WHERE "runId" = run.id AND "stepId" = '${MEASURED_BY}'
       ) film ON film.frames > 0
       JOIN LATERAL (
         SELECT (one->>'id') || ' ' || (one->>'version') AS key
         FROM jsonb_array_elements(run.manifest->'steps') one
         WHERE one->>'id' = step."stepId"
       ) about ON about.key = ANY($1)
       WHERE step.state = '${StepState.DONE}' AND step."startedAt" IS NOT NULL
     ), latest AS (
       SELECT *, row_number() OVER (
         PARTITION BY key ORDER BY "finishedAt" DESC
       ) AS place FROM ended
     )
     SELECT key,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY pace::double precision) AS pace
     FROM latest WHERE place <= ${LATEST} GROUP BY key`,
    [keys],
  );
  return new Map(found.map(({ key, pace }) => [key, pace]));
}
