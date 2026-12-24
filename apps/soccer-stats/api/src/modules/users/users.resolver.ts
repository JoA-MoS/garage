import {
  Resolver,
  Query,
  Mutation,
  Args,
  Context,
  ID,
  Subscription,
  ResolveField,
  Parent,
} from '@nestjs/graphql';
import { ForbiddenException, Inject, UseGuards } from '@nestjs/common';
import type { PubSub } from 'graphql-subscriptions';

import { User } from '../../entities/user.entity';
import { TeamMember, TeamRole } from '../../entities/team-member.entity';
import { Team } from '../../entities/team.entity';
import { TeamsService } from '../teams/teams.service';
import { AuthenticatedUser } from '../auth/authenticated-user.type';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequireTeamRole } from '../auth/require-team-role.decorator';
import { TeamAccessGuard } from '../auth/team-access.guard';
import {
  canSeeUser,
  visibleTeams,
  visibleUsers,
} from '../auth/team-visibility';
import { CurrentUser } from '../auth/user.decorator';
import { GraphQLContext } from '../dataloaders/graphql-context';
import { TeamMembersService } from '../team-members/team-members.service';

import { UsersService, UserType } from './users.service';
import { CreateUserInput } from './dto/create-user.input';
import { UpdateUserInput } from './dto/update-user.input';

@Resolver(() => User)
@UseGuards(ClerkAuthGuard)
export class UsersResolver {
  constructor(
    private readonly usersService: UsersService,
    private readonly teamsService: TeamsService,
    private readonly teamMembersService: TeamMembersService,
    @Inject('PUB_SUB') private pubSub: PubSub,
  ) {}

  // General user queries
  @Query(() => [User], { name: 'users' })
  async findAll(@Context() context: GraphQLContext) {
    return visibleUsers(context, await this.usersService.findAll(UserType.ALL));
  }

  @Query(() => User, { name: 'user' })
  async findOne(
    @Args('id', { type: () => ID }) id: string,
    @Context() context: GraphQLContext,
  ) {
    if (!(await canSeeUser(context, id))) {
      throw new ForbiddenException('You are not on a team with this person');
    }
    return this.usersService.findOne(id);
  }

  @Query(() => [User], { name: 'usersByName' })
  async findByName(
    @Args('name') name: string,
    @Context() context: GraphQLContext,
  ) {
    return visibleUsers(
      context,
      await this.usersService.findByName(name, UserType.ALL),
    );
  }

  @Query(() => [User], { name: 'usersByTeam' })
  @UseGuards(TeamAccessGuard)
  @RequireTeamRole([TeamRole.FAN])
  findByTeam(@Args('teamId', { type: () => ID }) teamId: string) {
    return this.usersService.findByTeam(teamId, UserType.ALL);
  }

  // Player-specific queries
  @Query(() => [User], { name: 'players' })
  async findAllPlayers(@Context() context: GraphQLContext) {
    return visibleUsers(
      context,
      await this.usersService.findAll(UserType.PLAYER),
    );
  }

  @Query(() => [User], { name: 'playersByName' })
  async findPlayersByName(
    @Args('name') name: string,
    @Context() context: GraphQLContext,
  ) {
    return visibleUsers(
      context,
      await this.usersService.findByName(name, UserType.PLAYER),
    );
  }

  @Query(() => [User], { name: 'playersByPosition' })
  async findByPosition(
    @Args('position') position: string,
    @Context() context: GraphQLContext,
  ) {
    return visibleUsers(
      context,
      await this.usersService.findByPosition(position),
    );
  }

  @Query(() => [User], { name: 'playersByTeam' })
  @UseGuards(TeamAccessGuard)
  @RequireTeamRole([TeamRole.FAN])
  findPlayersByTeam(@Args('teamId', { type: () => ID }) teamId: string) {
    return this.usersService.findByTeam(teamId, UserType.PLAYER);
  }

  // Coach-specific queries
  @Query(() => [User], { name: 'coaches' })
  async findAllCoaches(@Context() context: GraphQLContext) {
    return visibleUsers(
      context,
      await this.usersService.findAll(UserType.COACH),
    );
  }

  @Query(() => [User], { name: 'coachesByName' })
  async findCoachesByName(
    @Args('name') name: string,
    @Context() context: GraphQLContext,
  ) {
    return visibleUsers(
      context,
      await this.usersService.findByName(name, UserType.COACH),
    );
  }

  @Query(() => [User], { name: 'coachesByRole' })
  async findByCoachRole(
    @Args('role') role: string,
    @Context() context: GraphQLContext,
  ) {
    return visibleUsers(context, await this.usersService.findByCoachRole(role));
  }

  @Query(() => [User], { name: 'coachesByTeam' })
  @UseGuards(TeamAccessGuard)
  @RequireTeamRole([TeamRole.FAN])
  findCoachesByTeam(@Args('teamId', { type: () => ID }) teamId: string) {
    return this.usersService.findByTeam(teamId, UserType.COACH);
  }

  // Resolve fields for relationships
  @ResolveField(() => [Team])
  async teams(
    @Parent() user: User,
    @Context() context: GraphQLContext,
  ): Promise<Team[]> {
    // Get teams where user is either a player or coach
    const playerTeams = await this.teamsService.findByPlayerId(user.id);
    const coachTeams = await this.teamsService.findByCoachId(user.id);

    // Combine and deduplicate teams
    const allTeams = [...playerTeams, ...coachTeams];
    const uniqueTeams = allTeams.filter(
      (team, index, arr) => arr.findIndex((t) => t.id === team.id) === index,
    );

    return visibleTeams(context, user.id, uniqueTeams);
  }

  // General user mutations
  @Mutation(() => User)
  async createUser(@Args('createUserInput') createUserInput: CreateUserInput) {
    this.usersService.assertNoClerkId(createUserInput);
    const user = await this.usersService.create(createUserInput);
    this.pubSub.publish('userCreated', { userCreated: user });
    return user;
  }

  @Mutation(() => User)
  async updateUser(
    @Args('id', { type: () => ID }) id: string,
    @Args('updateUserInput') updateUserInput: UpdateUserInput,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    await this.usersService.assertCanEdit(id, updateUserInput, currentUser.id);
    const user = await this.usersService.update(id, updateUserInput);
    this.pubSub.publish('userUpdated', { userUpdated: user });
    return user;
  }

  @Mutation(() => Boolean)
  async removeUser(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    await this.usersService.assertCanRemove(id, currentUser.id);
    return this.usersService.remove(id);
  }

  // Player relationship mutations
  @Mutation(() => TeamMember)
  @UseGuards(ClerkAuthGuard, TeamAccessGuard)
  @RequireTeamRole([TeamRole.OWNER, TeamRole.MANAGER, TeamRole.COACH])
  async addPlayerToTeam(
    @Args('userId', { type: () => ID }) userId: string,
    @Args('teamId', { type: () => ID }) teamId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Args('jerseyNumber', { nullable: true }) jerseyNumber?: string,
    @Args('primaryPosition', { nullable: true }) primaryPosition?: string,
  ): Promise<TeamMember> {
    await this.teamMembersService.assertCanAddPerson(currentUser.id, userId);
    return this.usersService.addPlayerToTeam(
      userId,
      teamId,
      jerseyNumber,
      primaryPosition,
    );
  }

  @Mutation(() => Boolean)
  @UseGuards(ClerkAuthGuard, TeamAccessGuard)
  @RequireTeamRole([TeamRole.OWNER, TeamRole.MANAGER, TeamRole.COACH])
  removePlayerFromTeam(
    @Args('userId', { type: () => ID }) userId: string,
    @Args('teamId', { type: () => ID }) teamId: string,
  ): Promise<boolean> {
    return this.usersService.removePlayerFromTeam(userId, teamId);
  }

  // Coach relationship mutations
  @Mutation(() => TeamMember)
  @UseGuards(ClerkAuthGuard, TeamAccessGuard)
  @RequireTeamRole([TeamRole.OWNER, TeamRole.MANAGER])
  async addCoachToTeam(
    @Args('userId', { type: () => ID }) userId: string,
    @Args('teamId', { type: () => ID }) teamId: string,
    @Args('coachTitle') coachTitle: string,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Args('isGuest', { nullable: true, defaultValue: false }) isGuest?: boolean,
  ): Promise<TeamMember> {
    await this.teamMembersService.assertCanAddPerson(currentUser.id, userId);
    return this.usersService.addCoachToTeam(
      userId,
      teamId,
      coachTitle,
      isGuest,
    );
  }

  @Mutation(() => Boolean)
  @UseGuards(ClerkAuthGuard, TeamAccessGuard)
  @RequireTeamRole([TeamRole.OWNER, TeamRole.MANAGER])
  removeCoachFromTeam(
    @Args('userId', { type: () => ID }) userId: string,
    @Args('teamId', { type: () => ID }) teamId: string,
  ): Promise<boolean> {
    return this.usersService.removeCoachFromTeam(userId, teamId);
  }

  // Subscriptions
  @Subscription(() => User, {
    name: 'userUpdated',
    filter: (
      payload: { userUpdated: User },
      _variables: unknown,
      context: GraphQLContext,
    ) => canSeeUser(context, payload.userUpdated.id),
  })
  userUpdated() {
    return this.pubSub.asyncIterableIterator('userUpdated');
  }

  @Subscription(() => User, {
    name: 'userCreated',
    filter: (
      payload: { userCreated: User },
      _variables: unknown,
      context: GraphQLContext,
    ) => canSeeUser(context, payload.userCreated.id),
  })
  userCreated() {
    return this.pubSub.asyncIterableIterator('userCreated');
  }
}
