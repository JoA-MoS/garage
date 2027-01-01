interface Placed {
  stepId: string;
  needs: string[];
}

/** The steps in columns, each after all that it needs, and the lines between. */
export function layOut(steps: Placed[]): {
  columns: string[][];
  lines: [from: string, to: string][];
} {
  const needs = new Map(
    steps.map(({ stepId, needs }) => [
      stepId,
      needs.filter((need) => steps.some((step) => step.stepId === need)),
    ]),
  );
  const needsOf = (id: string) => needs.get(id) ?? [];
  const isBefore = (id: string, later: string): boolean =>
    needsOf(later).some((need) => need === id || isBefore(id, need));
  const columnOf = (id: string): number =>
    Math.max(-1, ...needsOf(id).map(columnOf)) + 1;

  const columns: string[][] = [];
  const lines: [string, string][] = [];
  for (const { stepId } of steps) {
    (columns[columnOf(stepId)] ??= []).push(stepId);
    for (const need of needsOf(stepId)) {
      const isRepeated = needsOf(stepId).some((other) => isBefore(need, other));
      if (!isRepeated) lines.push([need, stepId]);
    }
  }
  return { columns, lines };
}
