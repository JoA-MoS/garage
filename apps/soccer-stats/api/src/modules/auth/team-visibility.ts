import { Team } from '../../entities/team.entity';
import { TeamMember } from '../../entities/team-member.entity';
import { User } from '../../entities/user.entity';
import type { GraphQLContext } from '../dataloaders/graphql-context';

import { AuthenticatedUser } from './authenticated-user.type';

/**
 * Who may see what about a team and its people: only its active members, in
 * any role. Team names and colors are visible to anyone signed in, because
 * they are needed to pick an opponent.
 *
 * Guards don't run on field resolvers, so fields that lead to a team's people
 * call these. They go through DataLoaders, so a list costs one query.
 */
function viewerId(context: GraphQLContext): string | undefined {
  const req = context.req as { user?: AuthenticatedUser } | null;
  return req?.user?.id;
}

async function viewerTeamIds(context: GraphQLContext): Promise<Set<string>> {
  const id = viewerId(context);
  const memberships = id
    ? await context.loaders.teamMembersByUserIdLoader.load(id)
    : [];
  return new Set(memberships.map((m) => m.teamId));
}

export async function canSeeTeam(
  context: GraphQLContext,
  teamId: string,
): Promise<boolean> {
  return (await viewerTeamIds(context)).has(teamId);
}

/**
 * True if you are on one of the teams playing, in any role. The same rule as
 * GamesService.assertCanViewGame, for many games at once.
 */
export async function canSeeGame(
  context: GraphQLContext,
  gameId: string,
): Promise<boolean> {
  const id = viewerId(context);
  if (!id) {
    return false;
  }
  const [memberships, gameTeams] = await Promise.all([
    context.loaders.teamMembersByUserIdLoader.load(id),
    context.loaders.gameTeamsByGameLoader.load(gameId),
  ]);
  const playing = new Set(gameTeams.map((gameTeam) => gameTeam.teamId));
  return memberships.some((m) => playing.has(m.teamId) && m.roles?.length);
}

/** True for yourself and for anyone who shares a team with you. */
export async function canSeeUser(
  context: GraphQLContext,
  userId: string,
): Promise<boolean> {
  if (userId === viewerId(context)) {
    return true;
  }
  const [mine, theirs] = await Promise.all([
    viewerTeamIds(context),
    context.loaders.teamMembersByUserIdLoader.load(userId),
  ]);
  return theirs.some((m) => mine.has(m.teamId));
}

export async function visibleUsers(
  context: GraphQLContext,
  users: User[],
): Promise<User[]> {
  const visible = await Promise.all(
    users.map((user) => canSeeUser(context, user.id)),
  );
  return users.filter((_, index) => visible[index]);
}

/** A person's memberships, less those in teams the viewer isn't on. */
export async function visibleMemberships(
  context: GraphQLContext,
  userId: string,
  memberships: TeamMember[],
): Promise<TeamMember[]> {
  if (userId === viewerId(context)) {
    return memberships;
  }
  const mine = await viewerTeamIds(context);
  return memberships.filter((m) => mine.has(m.teamId));
}

export async function visibleTeams(
  context: GraphQLContext,
  userId: string,
  teams: Team[],
): Promise<Team[]> {
  if (userId === viewerId(context)) {
    return teams;
  }
  const mine = await viewerTeamIds(context);
  return teams.filter((team) => mine.has(team.id));
}
