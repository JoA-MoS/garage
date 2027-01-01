import type { ReplacedAnswer } from '../entities';

type Document = Record<string, unknown>;

/** What to ask again takes out of the settings, and what stays known of it. */
interface Removal {
  /** Null if there is no answer. */
  replaced: ReplacedAnswer | null;
  changes: Document;
}

/** By step. A question not listed here can be answered without being asked. */
const REMOVALS: Record<string, (settings: Document) => Removal> = {
  /** The sizes and lines stay, for they still describe the field. */
  field: ({ field }) => {
    const value = field as Document | null | undefined;
    const isMarked = Object.keys(value?.['marks'] ?? {}).length > 0;
    if (!value || !isMarked) return { replaced: null, changes: {} };
    return {
      replaced: { stepId: 'field', value },
      changes: { field: { ...value, marks: {}, marks_panorama: null } },
    };
  },
  /** The splits stay, so that the coach sees the groups that were named. */
  groups: ({ groups, groups_proposal = null }) => {
    if (!Array.isArray(groups) || !groups.length) {
      return { replaced: null, changes: {} };
    }
    return {
      replaced: { stepId: 'groups', value: { groups, groups_proposal } },
      changes: { groups: [] },
    };
  },
};

export const canAskAgain = (stepId: string): boolean =>
  Object.keys(REMOVALS).includes(stepId);

export const removeAnswer = (stepId: string, settings: Document): Removal =>
  REMOVALS[stepId](settings);
