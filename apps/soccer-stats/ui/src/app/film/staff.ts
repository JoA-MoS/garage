import type { FilmMembership } from './film-operations';

/** Who sees film, as the video API decides it. */
const STAFF = ['OWNER', 'MANAGER', 'COACH'];

/** Those of these teams on whose staff the viewer is. */
export const staffTeams = (
  memberships: FilmMembership[],
  teamIds: string[],
): string[] =>
  teamIds.filter((id) =>
    memberships.some(
      ({ teamId, isActive, roles }) =>
        teamId === id &&
        isActive &&
        roles?.some(({ role }) => STAFF.includes(role)),
    ),
  );
