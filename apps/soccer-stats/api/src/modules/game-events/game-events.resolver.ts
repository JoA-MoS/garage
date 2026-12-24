import {
  Resolver,
  Query,
  Mutation,
  Args,
  ID,
  Subscription,
  Context,
} from '@nestjs/graphql';
import { UseGuards, Inject, BadRequestException } from '@nestjs/common';
import type { PubSub } from 'graphql-subscriptions';

import { GameEvent } from '../../entities/game-event.entity';
import { Public } from '../auth/public.decorator';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { CurrentUser } from '../auth/user.decorator';
import { AuthenticatedUser } from '../auth/authenticated-user.type';
import { DataLoadersService, GraphQLContext } from '../dataloaders';

import { GameEventsService } from './game-events.service';
import { GameManagerGuard } from './game-manager.guard';
import { SubstitutePlayerInput } from './dto/substitute-player.input';
import { RecordGoalInput } from './dto/record-goal.input';
import { UpdateGoalInput } from './dto/update-goal.input';
import { RecordFormationChangeInput } from './dto/record-formation-change.input';
import { RecordPositionChangeInput } from './dto/record-position-change.input';
import { SwapPositionsInput } from './dto/swap-positions.input';
import { BatchLineupChangesInput } from './dto/batch-lineup-changes.input';
import { SetSecondHalfLineupInput } from './dto/set-second-half-lineup.input';
import { BringPlayerOntoFieldInput } from './dto/bring-player-onto-field.input';
import { RemovePlayerFromFieldInput } from './dto/remove-player-from-field.input';
import { AddToGameRosterInput } from './dto/add-to-game-roster.input';
import { StartPeriodInput } from './dto/start-period.input';
import { EndPeriodInput } from './dto/end-period.input';
import { GameLineup } from './dto/game-lineup.output';
import { GameRoster } from './dto/game-roster.output';
import { PlayerPositionStats } from './dto/player-position-stats.output';
import { PlayerFullStats } from './dto/player-full-stats.output';
import { PlayerStatsInput } from './dto/player-stats.input';
import { PlayerCareerStats } from './dto/player-career-stats.output';
import { DependentEventsResult } from './dto/dependent-event.output';
import { GameEventSubscriptionPayload } from './dto/game-event-subscription.output';
import { SecondHalfLineupResult } from './dto/set-second-half-lineup.output';
import { PeriodResult } from './dto/period-result.output';

@Resolver(() => GameEvent)
@UseGuards(ClerkAuthGuard, GameManagerGuard)
export class GameEventsResolver {
  constructor(
    private readonly gameEventsService: GameEventsService,
    @Inject('PUB_SUB') private pubSub: PubSub,
    private readonly dataLoadersService: DataLoadersService,
  ) {}

  @Query(() => GameLineup, { name: 'gameLineup' })
  @Public()
  getGameLineup(
    @Args('gameTeamId', { type: () => ID }) gameTeamId: string,
  ): Promise<GameLineup> {
    return this.gameEventsService.getGameLineup(gameTeamId);
  }

  @Query(() => GameRoster, {
    description: 'Get current game roster with player positions',
  })
  @Public()
  async gameRoster(
    @Args('gameTeamId', { type: () => ID }) gameTeamId: string,
  ): Promise<GameRoster> {
    return this.gameEventsService.getGameRoster(gameTeamId);
  }

  @Query(() => [GameEvent], { name: 'gameEvents' })
  @Public()
  getGameEvents(
    @Args('gameTeamId', { type: () => ID }) gameTeamId: string,
  ): Promise<GameEvent[]> {
    return this.gameEventsService.findEventsByGameTeam(gameTeamId);
  }

  @Query(() => GameEvent, { name: 'gameEvent', nullable: true })
  @Public()
  getGameEvent(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<GameEvent | null> {
    return this.gameEventsService.findOne(id);
  }

  @Mutation(() => GameEvent, {
    name: 'bringPlayerOntoField',
    description:
      'Bring a player onto the field during a game (creates SUBSTITUTION_IN event). Used at halftime or when adding to an empty position mid-game.',
  })
  bringPlayerOntoField(
    @Args('input') input: BringPlayerOntoFieldInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GameEvent> {
    return this.gameEventsService.bringPlayerOntoField(input, user.id);
  }

  @Mutation(() => GameEvent, {
    name: 'removePlayerFromField',
    description:
      'Remove a player from the field without replacement (injury, red card, etc.). Creates only a SUBSTITUTION_OUT event.',
  })
  removePlayerFromField(
    @Args('input') input: RemovePlayerFromFieldInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GameEvent> {
    return this.gameEventsService.removePlayerFromField(input, user.id);
  }

  @Mutation(() => GameEvent, {
    name: 'addPlayerToGameRoster',
    description:
      'Add a player to the game roster. Creates a GAME_ROSTER event. Without position = bench player (available to sub in). With position = planned starter.',
  })
  addPlayerToGameRoster(
    @Args('input') input: AddToGameRosterInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GameEvent> {
    return this.gameEventsService.addPlayerToGameRoster(input, user.id);
  }

  @Mutation(() => Boolean, { name: 'removeFromLineup' })
  removeFromLineup(
    @Args('gameEventId', { type: () => ID }) gameEventId: string,
  ): Promise<boolean> {
    return this.gameEventsService.removeFromLineup(gameEventId);
  }

  @Mutation(() => GameEvent, { name: 'updatePlayerPosition' })
  updatePlayerPosition(
    @Args('gameEventId', { type: () => ID }) gameEventId: string,
    @Args('position', {
      type: () => String,
      nullable: true,
      description: 'Field position code; null moves the player to the bench',
    })
    position: string | null,
  ): Promise<GameEvent> {
    return this.gameEventsService.updatePlayerPosition(gameEventId, position);
  }

  @Mutation(() => [GameEvent], { name: 'substitutePlayer' })
  substitutePlayer(
    @Args('input') input: SubstitutePlayerInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GameEvent[]> {
    return this.gameEventsService.substitutePlayer(input, user.id);
  }

  @Mutation(() => GameEvent, { name: 'recordGoal' })
  recordGoal(
    @Args('input') input: RecordGoalInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GameEvent> {
    return this.gameEventsService.recordGoal(input, user.id);
  }

  @Mutation(() => GameEvent, {
    name: 'recordFormationChange',
    description: 'Record a formation change event during a game',
  })
  recordFormationChange(
    @Args('input') input: RecordFormationChangeInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GameEvent> {
    return this.gameEventsService.recordFormationChange(input, user.id);
  }

  @Mutation(() => GameEvent, {
    name: 'recordPositionChange',
    description:
      'Record a position change event during a game for accurate position-time tracking',
  })
  recordPositionChange(
    @Args('input') input: RecordPositionChangeInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GameEvent> {
    return this.gameEventsService.recordPositionChange(input, user.id);
  }

  @Mutation(() => Boolean, { name: 'deleteGoal' })
  deleteGoal(
    @Args('gameEventId', { type: () => ID }) gameEventId: string,
  ): Promise<boolean> {
    return this.gameEventsService.deleteGoal(gameEventId);
  }

  @Mutation(() => Boolean, { name: 'deleteSubstitution' })
  deleteSubstitution(
    @Args('gameEventId', { type: () => ID }) gameEventId: string,
  ): Promise<boolean> {
    return this.gameEventsService.deleteSubstitution(gameEventId);
  }

  @Mutation(() => Boolean, { name: 'deletePositionSwap' })
  deletePositionSwap(
    @Args('gameEventId', { type: () => ID }) gameEventId: string,
  ): Promise<boolean> {
    return this.gameEventsService.deletePositionSwap(gameEventId);
  }

  @Mutation(() => Boolean, { name: 'deleteStarterEntry' })
  deleteStarterEntry(
    @Args('gameEventId', { type: () => ID }) gameEventId: string,
  ): Promise<boolean> {
    return this.gameEventsService.deleteStarterEntry(gameEventId);
  }

  @Mutation(() => GameEvent, { name: 'updateGoal' })
  updateGoal(@Args('input') input: UpdateGoalInput): Promise<GameEvent> {
    return this.gameEventsService.updateGoal(input);
  }

  @Mutation(() => [GameEvent], { name: 'swapPositions' })
  swapPositions(
    @Args('input') input: SwapPositionsInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GameEvent[]> {
    return this.gameEventsService.swapPositions(input, user.id);
  }

  @Mutation(() => [GameEvent], {
    name: 'batchLineupChanges',
    description:
      'Process multiple lineup changes (substitutions and swaps) in a single request',
  })
  async batchLineupChanges(
    @Args('input') input: BatchLineupChangesInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GameEvent[]> {
    const result = await this.gameEventsService.batchLineupChanges(
      input,
      user.id,
    );
    return result.events;
  }

  @Mutation(() => SecondHalfLineupResult, {
    name: 'setSecondHalfLineup',
    description:
      'Set the second half lineup during halftime. Subs everyone out and in with new positions.',
  })
  setSecondHalfLineup(
    @Args('input') input: SetSecondHalfLineupInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SecondHalfLineupResult> {
    return this.gameEventsService.setSecondHalfLineup(input, user.id);
  }

  @Mutation(() => PeriodResult, {
    name: 'startPeriod',
    description:
      'Start a period by creating PERIOD_START event and SUB_IN events for the lineup. SUB_IN events are created as children of the PERIOD_START event.',
  })
  startPeriod(
    @Args('input') input: StartPeriodInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PeriodResult> {
    return this.gameEventsService.startPeriod(input, user.id);
  }

  @Mutation(() => PeriodResult, {
    name: 'endPeriod',
    description:
      'End a period by creating PERIOD_END event and SUB_OUT events for all on-field players. Queries current lineup from database. SUB_OUT events are created as children of the PERIOD_END event.',
  })
  endPeriod(
    @Args('input') input: EndPeriodInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PeriodResult> {
    return this.gameEventsService.endPeriod(input, user.id);
  }

  @Query(() => [PlayerPositionStats], { name: 'playerPositionStats' })
  @Public()
  getPlayerPositionStats(
    @Args('gameTeamId', { type: () => ID }) gameTeamId: string,
  ): Promise<PlayerPositionStats[]> {
    return this.gameEventsService.getPlayerPositionStats(gameTeamId);
  }

  @Query(() => [PlayerFullStats], { name: 'playerStats' })
  @Public()
  getPlayerStats(
    @Args('input') input: PlayerStatsInput,
  ): Promise<PlayerFullStats[]> {
    return this.gameEventsService.getPlayerStats(input);
  }

  @Query(() => PlayerCareerStats, { name: 'playerCareerStats' })
  @Public()
  getPlayerCareerStats(
    @Args('playerId', { type: () => ID }) playerId: string,
  ): Promise<PlayerCareerStats> {
    return this.gameEventsService.getPlayerCareerStats(playerId);
  }

  @Query(() => DependentEventsResult, { name: 'dependentEvents' })
  @Public()
  getDependentEvents(
    @Args('gameEventId', { type: () => ID }) gameEventId: string,
  ): Promise<DependentEventsResult> {
    return this.gameEventsService.findDependentEvents(gameEventId);
  }

  @Mutation(() => Boolean, { name: 'deleteEventWithCascade' })
  deleteEventWithCascade(
    @Args('gameEventId', { type: () => ID }) gameEventId: string,
    @Args('eventType') eventType: string,
  ): Promise<boolean> {
    const validTypes = [
      'goal',
      'substitution',
      'position_swap',
      'starter_entry',
    ];
    if (!validTypes.includes(eventType)) {
      throw new BadRequestException(
        `Invalid event type: ${eventType}. Must be one of: ${validTypes.join(
          ', ',
        )}`,
      );
    }
    return this.gameEventsService.deleteEventWithCascade(
      gameEventId,
      eventType as 'goal' | 'substitution' | 'position_swap' | 'starter_entry',
    );
  }

  @Mutation(() => GameEvent, { name: 'resolveEventConflict' })
  resolveEventConflict(
    @Args('conflictId', { type: () => ID }) conflictId: string,
    @Args('selectedEventId', { type: () => ID }) selectedEventId: string,
    @Args('keepAll', { nullable: true }) keepAll?: boolean,
  ): Promise<GameEvent> {
    return this.gameEventsService.resolveEventConflict(
      conflictId,
      selectedEventId,
      keepAll,
    );
  }

  @Subscription(() => GameEventSubscriptionPayload, {
    name: 'gameEventChanged',
    filter: (
      payload: { gameEventChanged: GameEventSubscriptionPayload },
      variables: { gameId: string },
    ) => payload.gameEventChanged.gameId === variables.gameId,
  })
  @Public()
  gameEventChanged(
    @Args('gameId', { type: () => ID }) gameId: string,
    @Context() context: GraphQLContext,
  ) {
    const source = this.pubSub.asyncIterableIterator<{
      gameEventChanged: GameEventSubscriptionPayload;
    }>(`gameEvent:${gameId}`);
    return this.withFreshLoadersPerEvent(source, context);
  }

  /**
   * The GraphQL context (and its DataLoaders) is created once for the
   * lifetime of a WebSocket subscription, not per emitted event. Event
   * payloads published to this subscription are slimmed (see
   * createSlimGameEventForSubscription), so GameEventFieldsResolver
   * re-resolves relations like eventType/player/childEvents via DataLoader
   * for every event. Without fresh loaders per event, the first event's
   * loader results (e.g. an empty childEvents list) would stay cached in
   * the shared context for the rest of the subscription and mask later
   * updates to the same entity. Swap in a fresh loader set right before
   * each event is handed off to field resolution.
   */
  private async *withFreshLoadersPerEvent<T>(
    source: AsyncIterable<T>,
    context: GraphQLContext,
  ): AsyncGenerator<T> {
    for await (const value of source) {
      context.loaders = this.dataLoadersService.createLoaders();
      yield value;
    }
  }

  // Note: The `period` field is now a computed getter on the GameEvent entity itself,
  // so no @ResolveField is needed here. See GameEvent.period getter.
}
