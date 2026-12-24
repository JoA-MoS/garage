import { Resolver, ResolveField, Parent, Context } from '@nestjs/graphql';

import { User } from '../../entities/user.entity';
import { Team } from '../../entities/team.entity';
import { TeamMember } from '../../entities/team-member.entity';
import {
  canSeeUser,
  visibleMemberships,
  visibleTeams,
} from '../auth/team-visibility';
import { GraphQLContext } from '../dataloaders';

/**
 * Resolver for User entity field-level data loading.
 *
 * Uses DataLoaders to batch database queries and solve the N+1 problem.
 * Each field resolver only triggers when that field is actually queried.
 *
 * This resolver handles relationship fields for users regardless of whether
 * they're accessed as players, coaches, or general users.
 */
@Resolver(() => User)
export class UserFieldsResolver {
  /**
   * Resolves the 'teamMemberships' field on User.
   * Uses DataLoader to batch multiple membership lookups into a single query.
   *
   * Returns the user's team memberships with their roles.
   */
  @ResolveField(() => [TeamMember], {
    description: "User's team memberships (with roles)",
  })
  async teamMemberships(
    @Parent() user: User,
    @Context() context: GraphQLContext,
  ): Promise<TeamMember[]> {
    // Use the DataLoader to batch the query unless it was already loaded
    const memberships =
      user.teamMemberships ??
      (await context.loaders.teamMembersByUserIdLoader.load(user.id));
    return visibleMemberships(context, user.id, memberships);
  }

  /**
   * Resolves the 'teams' field on User.
   * Returns all teams the user is a member of (any role).
   */
  @ResolveField(() => [Team], {
    description: 'All teams the user is a member of',
  })
  async teams(
    @Parent() user: User,
    @Context() context: GraphQLContext,
  ): Promise<Team[]> {
    // Use the DataLoader to batch the query unless it was already loaded
    const memberships =
      user.teamMemberships ??
      (await context.loaders.teamMembersByUserIdLoader.load(user.id));
    return visibleTeams(
      context,
      user.id,
      memberships.filter((tm) => tm.isActive && tm.team).map((tm) => tm.team),
    );
  }

  @ResolveField(() => String, { nullable: true })
  async email(
    @Parent() user: User,
    @Context() context: GraphQLContext,
  ): Promise<string | null> {
    return this.ifTeammate(context, user, user.email);
  }

  @ResolveField(() => String, { nullable: true })
  async phone(
    @Parent() user: User,
    @Context() context: GraphQLContext,
  ): Promise<string | null> {
    return this.ifTeammate(context, user, user.phone);
  }

  @ResolveField(() => Date, { nullable: true })
  async dateOfBirth(
    @Parent() user: User,
    @Context() context: GraphQLContext,
  ): Promise<Date | null> {
    // The database driver returns date columns as 'YYYY-MM-DD' strings, which
    // the DateTime scalar can't serialize
    const born = user.dateOfBirth && new Date(user.dateOfBirth);
    return this.ifTeammate(context, user, born);
  }

  @ResolveField(() => String, { nullable: true })
  async clerkId(
    @Parent() user: User,
    @Context() context: GraphQLContext,
  ): Promise<string | null> {
    return this.ifTeammate(context, user, user.clerkId);
  }

  /** Contact details are only for the person and people on their teams. */
  private async ifTeammate<T>(
    context: GraphQLContext,
    user: User,
    value: T | null | undefined,
  ): Promise<T | null> {
    if (value === null || value === undefined) {
      return null;
    }
    return (await canSeeUser(context, user.id)) ? value : null;
  }
}
