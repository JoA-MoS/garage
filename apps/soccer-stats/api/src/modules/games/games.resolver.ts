import {
  Resolver,
  Query,
  Mutation,
  Args,
  ID,
  Subscription,
} from '@nestjs/graphql';
import { Inject, Logger, UseGuards } from '@nestjs/common';
import type { PubSub } from 'graphql-subscriptions';

import { Game } from '../../entities/game.entity';
import { GameTeam } from '../../entities/game-team.entity';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { CurrentUser } from '../auth/user.decorator';
import { AuthenticatedUser } from '../auth/authenticated-user.type';

import { GamesService } from './games.service';
import { CreateGameInput } from './dto/create-game.input';
import { UpdateGameInput } from './dto/update-game.input';
import { UpdateGameTeamInput } from './dto/update-game-team.input';

@Resolver(() => Game)
@UseGuards(ClerkAuthGuard)
export class GamesResolver {
  private readonly logger = new Logger(GamesResolver.name);

  constructor(
    private readonly gamesService: GamesService,
    @Inject('PUB_SUB') private pubSub: PubSub,
  ) {}

  @Query(() => [Game], { name: 'games' })
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.gamesService.findAllForUser(user.id);
  }

  @Query(() => Game, { name: 'game' })
  async findOne(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.gamesService.assertCanViewGame(id, user.id);
    return this.gamesService.findOne(id);
  }

  @Mutation(() => Game)
  async createGame(
    @Args('createGameInput') createGameInput: CreateGameInput,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.logger.log(
      `Creating game with input: ${JSON.stringify(createGameInput)}`,
    );
    const game = await this.gamesService.create(createGameInput, user.id);
    try {
      await this.pubSub.publish('gameCreated', { gameCreated: game });
    } catch (error) {
      // Non-fatal: mutation succeeded but real-time notification failed
      this.logger.warn(
        'Real-time notification failed - subscribers may have stale data',
        {
          error: error instanceof Error ? error.message : String(error),
          gameId: game.id,
          eventType: 'gameCreated',
        },
      );
    }
    return game;
  }

  @Mutation(() => Game)
  async updateGame(
    @Args('id', { type: () => ID }) id: string,
    @Args('updateGameInput') updateGameInput: UpdateGameInput,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.logger.log(`Updating game ${id} for user: ${user.id}`);
    await this.gamesService.assertCanUpdateGame(id, updateGameInput, user.id);
    const game = await this.gamesService.update(id, updateGameInput, user.id);
    try {
      await this.pubSub.publish('gameUpdated', { gameUpdated: game });
    } catch (error) {
      // Non-fatal: mutation succeeded but real-time notification failed
      this.logger.warn(
        'Real-time notification failed - subscribers may have stale data',
        {
          error: error instanceof Error ? error.message : String(error),
          gameId: game.id,
          eventType: 'gameUpdated',
        },
      );
    }
    return game;
  }

  @Mutation(() => Boolean)
  removeGame(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.gamesService.remove(id, user.id);
  }

  @Mutation(() => Game, {
    description:
      'Reopen a completed game to allow adding missed events. ' +
      'Deletes GAME_END and child events, sets status to SECOND_HALF.',
  })
  async reopenGame(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.logger.log(`Reopening game ${id} for user: ${user.id}`);
    const game = await this.gamesService.reopenGame(id, user.id);
    try {
      await this.pubSub.publish('gameUpdated', { gameUpdated: game });
    } catch (error) {
      this.logger.warn(
        'Real-time notification failed - subscribers may have stale data',
        {
          error: error instanceof Error ? error.message : String(error),
          gameId: game.id,
          eventType: 'gameUpdated',
        },
      );
    }
    return game;
  }

  @Mutation(() => GameTeam, {
    description: 'Update game team settings (formation, stats tracking level)',
  })
  async updateGameTeam(
    @Args('gameTeamId', { type: () => ID }) gameTeamId: string,
    @Args('updateGameTeamInput') updateGameTeamInput: UpdateGameTeamInput,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const gameTeam = await this.gamesService.updateGameTeam(
      gameTeamId,
      updateGameTeamInput,
      user.id,
    );
    try {
      await this.pubSub.publish('gameTeamUpdated', {
        gameTeamUpdated: gameTeam,
      });
    } catch (error) {
      // Non-fatal: mutation succeeded but real-time notification failed
      this.logger.warn(
        'Real-time notification failed - subscribers may have stale data',
        {
          error: error instanceof Error ? error.message : String(error),
          gameTeamId: gameTeam.id,
          eventType: 'gameTeamUpdated',
        },
      );
    }
    return gameTeam;
  }

  @Subscription(() => Game, {
    name: 'gameUpdated',
    filter: (payload: { gameUpdated: Game }, variables: { gameId: string }) =>
      payload.gameUpdated.id === variables.gameId,
  })
  async gameUpdated(
    @Args('gameId', { type: () => ID }) gameId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.gamesService.assertCanViewGame(gameId, user.id);
    return this.pubSub.asyncIterableIterator('gameUpdated');
  }

  @Subscription(() => Game, {
    name: 'gameCreated',
    filter(
      this: GamesResolver,
      payload: { gameCreated: Game },
      _variables: unknown,
      context: { req: { user: AuthenticatedUser } },
    ) {
      return this.gamesService
        .assertCanViewGame(payload.gameCreated.id, context.req.user.id)
        .then(
          () => true,
          () => false,
        );
    },
  })
  gameCreated() {
    return this.pubSub.asyncIterableIterator('gameCreated');
  }

  @Subscription(() => GameTeam, {
    name: 'gameTeamUpdated',
    description:
      'Subscribe to game team updates (stats tracking level changes)',
    filter: (
      payload: { gameTeamUpdated: GameTeam },
      variables: { gameId: string },
    ) => payload.gameTeamUpdated.gameId === variables.gameId,
  })
  async gameTeamUpdated(
    @Args('gameId', { type: () => ID }) gameId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.gamesService.assertCanViewGame(gameId, user.id);
    return this.pubSub.asyncIterableIterator('gameTeamUpdated');
  }
}
