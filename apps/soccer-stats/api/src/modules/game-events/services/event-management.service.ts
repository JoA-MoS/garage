import {
  ConflictException,
  Injectable,
  NotFoundException,
  BadRequestException,
  forwardRef,
  Inject,
} from '@nestjs/common';

import { GameEvent } from '../../../entities/game-event.entity';
import { GameTeam } from '../../../entities/game-team.entity';
import { RecordFormationChangeInput } from '../dto/record-formation-change.input';
import {
  RecordPositionChangeInput,
  PositionChangeReason,
} from '../dto/record-position-change.input';
import { SwapPositionsInput } from '../dto/swap-positions.input';
import {
  DependentEvent,
  DependentEventsResult,
} from '../dto/dependent-event.output';
import { GameEventAction } from '../dto/game-event-subscription.output';
import {
  assertClientUuid,
  resolveOccurredAt,
} from '../utils/client-action.util';

import { EventCoreService } from './event-core.service';
import { GoalService } from './goal.service';
import {
  SubstitutionService,
  type ActionWriteContext,
} from './substitution.service';
import { ActionReceiptService } from './action-receipt.service';

/**
 * Service responsible for event management operations.
 * Handles event queries, cascading deletes, conflict resolution, and position changes.
 */
@Injectable()
export class EventManagementService {
  constructor(
    private readonly coreService: EventCoreService,
    @Inject(forwardRef(() => GoalService))
    private readonly goalService: GoalService,
    @Inject(forwardRef(() => SubstitutionService))
    private readonly substitutionService: SubstitutionService,
    private readonly receipts: ActionReceiptService,
  ) {}

  private get gameEventsRepository() {
    return this.coreService.gameEventsRepository;
  }

  private get teamsRepository() {
    return this.coreService.teamsRepository;
  }

  /**
   * Replay for single-event actions: the recorded event, or a conflict if it
   * has been deleted since.
   */
  private async loadReplayedEvent(
    actionId: string | undefined,
    eventIds: string[],
  ): Promise<GameEvent> {
    const [event] = await this.receipts.loadEvents(eventIds);
    if (!event) {
      throw new ConflictException(
        `Action ${actionId} was already applied; its events have since been deleted`,
      );
    }
    return event;
  }

  /**
   * Record a formation change event.
   * Creates a FORMATION_CHANGE event and updates the GameTeam's formation.
   * The event and the formation update commit together.
   */
  async recordFormationChange(
    input: RecordFormationChangeInput,
    recordedByUserId: string,
  ): Promise<GameEvent> {
    assertClientUuid(input.eventId, 'eventId');
    const occurredAt = resolveOccurredAt(input.occurredAt);

    const gameTeam = await this.coreService.getGameTeam(input.gameTeamId);
    const formationEventType =
      this.coreService.getEventTypeByName('FORMATION_CHANGE');

    // Get the current formation before updating
    const previousFormation = gameTeam.formation;

    const { result, replayed } = await this.receipts.applyOnce(
      {
        actionId: input.actionId,
        gameId: gameTeam.gameId,
        recordedByUserId,
        kind: 'recordFormationChange',
      },
      {
        apply: async (manager) => {
          const events = manager.getRepository(GameEvent);

          // Create FORMATION_CHANGE event. insert, not save: save() with an
          // existing id would UPDATE that row.
          const formationEvent = events.create({
            id: input.eventId,
            gameId: gameTeam.gameId,
            gameTeamId: input.gameTeamId,
            eventTypeId: formationEventType.id,
            recordedByUserId,
            period: input.period,
            periodSecond: input.periodSecond,
            occurredAt,
            formation: input.formation,
            metadata: {
              previousFormation: previousFormation || null,
              newFormation: input.formation,
            },
          });
          await events.insert(formationEvent);

          // Update the GameTeam's current formation in the same transaction
          await manager
            .getRepository(GameTeam)
            .update({ id: input.gameTeamId }, { formation: input.formation });

          // Return event with relations loaded
          const eventWithRelations = await events.findOneOrFail({
            where: { id: formationEvent.id },
            relations: ['eventType', 'recordedByUser', 'gameTeam', 'game'],
          });
          return { result: eventWithRelations, eventIds: [formationEvent.id] };
        },
        replay: (eventIds) => this.loadReplayedEvent(input.actionId, eventIds),
      },
    );

    // Publish the event to subscribers (once; a replay was already published)
    if (!replayed) {
      await this.coreService.publishGameEvent(
        gameTeam.gameId,
        GameEventAction.CREATED,
        result,
      );
    }

    return result;
  }

  /**
   * Record a position change event for a player.
   * Creates a POSITION_CHANGE event to track when a player changes position mid-game.
   * This enables accurate position-time tracking for statistics.
   */
  async recordPositionChange(
    input: RecordPositionChangeInput,
    recordedByUserId: string,
  ): Promise<GameEvent> {
    assertClientUuid(input.eventId, 'eventId');
    const occurredAt = resolveOccurredAt(input.occurredAt);

    const gameTeam = await this.coreService.getGameTeam(input.gameTeamId);
    const positionChangeType =
      this.coreService.getEventTypeByName('POSITION_CHANGE');

    const { result, replayed } = await this.receipts.applyOnce(
      {
        actionId: input.actionId,
        gameId: gameTeam.gameId,
        recordedByUserId,
        kind: 'recordPositionChange',
      },
      {
        apply: async (manager) => {
          const eventsRepo = manager.getRepository(GameEvent);

          // Get the player's current entry event to find their current position
          const playerEntryEvent = await eventsRepo.findOne({
            where: { id: input.playerEventId },
            relations: ['eventType', 'player'],
          });

          if (!playerEntryEvent) {
            throw new NotFoundException(
              `Player event ${input.playerEventId} not found`,
            );
          }

          // Get the player's current position (from latest position-affecting event)
          const events = await eventsRepo.find({
            where: { gameTeamId: input.gameTeamId },
            relations: ['eventType'],
            order: { period: 'ASC', periodSecond: 'ASC', createdAt: 'ASC' },
          });

          // Find the player's current position by replaying their position history
          const playerKey =
            playerEntryEvent.playerId || playerEntryEvent.externalPlayerName;
          let previousPosition: string | undefined;

          for (const event of events) {
            const eventPlayerKey = event.playerId || event.externalPlayerName;
            if (eventPlayerKey !== playerKey) continue;

            // Track position from relevant events
            // Note: Players enter the field via SUBSTITUTION_IN (including starters at period 1, second 0)
            if (
              ['SUBSTITUTION_IN', 'POSITION_SWAP', 'POSITION_CHANGE'].includes(
                event.eventType.name,
              )
            ) {
              if (event.position) {
                previousPosition = event.position;
              }
            }
          }

          // Create POSITION_CHANGE event. insert, not save: save() with an
          // existing id would UPDATE that row.
          const positionChangeEvent = eventsRepo.create({
            id: input.eventId,
            gameId: gameTeam.gameId,
            gameTeamId: input.gameTeamId,
            eventTypeId: positionChangeType.id,
            playerId: playerEntryEvent.playerId,
            externalPlayerName: playerEntryEvent.externalPlayerName,
            externalPlayerNumber: playerEntryEvent.externalPlayerNumber,
            recordedByUserId,
            period: input.period,
            periodSecond: input.periodSecond,
            occurredAt,
            position: input.newPosition,
            metadata: {
              previousPosition: previousPosition || null,
              newPosition: input.newPosition,
              reason: input.reason || PositionChangeReason.TACTICAL,
            },
          });
          await eventsRepo.insert(positionChangeEvent);

          // Return event with relations loaded
          const eventWithRelations = await eventsRepo.findOneOrFail({
            where: { id: positionChangeEvent.id },
            relations: [
              'eventType',
              'player',
              'recordedByUser',
              'gameTeam',
              'game',
            ],
          });
          return {
            result: eventWithRelations,
            eventIds: [positionChangeEvent.id],
          };
        },
        replay: (eventIds) => this.loadReplayedEvent(input.actionId, eventIds),
      },
    );

    // Publish the event to subscribers (once; a replay was already published)
    if (!replayed) {
      await this.coreService.publishGameEvent(
        gameTeam.gameId,
        GameEventAction.CREATED,
        result,
      );
    }

    return result;
  }

  /**
   * Swap two on-field players' positions. Creates two linked POSITION_SWAP
   * events in one transaction. With `actionId`, a retry returns the
   * original events instead of swapping again.
   */
  async swapPositions(
    input: SwapPositionsInput,
    recordedByUserId: string,
  ): Promise<GameEvent[]> {
    const occurredAt = resolveOccurredAt(input.occurredAt);
    const gameTeam = await this.coreService.getGameTeam(input.gameTeamId);

    const { result, replayed } = await this.receipts.applyOnce(
      {
        actionId: input.actionId,
        gameId: gameTeam.gameId,
        recordedByUserId,
        kind: 'swapPositions',
      },
      {
        apply: async (manager) => {
          const events = await this.applySwap(
            {
              events: manager.getRepository(GameEvent),
              gameId: gameTeam.gameId,
              recordedByUserId,
              occurredAt,
            },
            input,
          );
          return { result: events, eventIds: events.map((e) => e.id) };
        },
        replay: (eventIds) => this.receipts.loadEvents(eventIds),
      },
    );

    // Publish after commit, never on a replay. swap1 is the primary event;
    // field resolvers handle relation loading for subscribers.
    if (!replayed) {
      await this.coreService.publishGameEvent(
        gameTeam.gameId,
        GameEventAction.CREATED,
        result[0],
      );
    }

    return result;
  }

  /**
   * Writes a swap's two POSITION_SWAP events inside the caller's
   * transaction, with no receipt and no publishing (the caller owns both).
   * Used directly by batchLineupChanges.
   */
  async applySwap(
    ctx: ActionWriteContext,
    input: SwapPositionsInput,
  ): Promise<[GameEvent, GameEvent]> {
    assertClientUuid(input.swap1EventId, 'swap1EventId');
    assertClientUuid(input.swap2EventId, 'swap2EventId');
    const { events } = ctx;

    // Read through the transaction: in a batch a player may have been
    // subbed in earlier in the same, not-yet-committed, action.
    const [player1Event, player2Event] = await Promise.all([
      events.findOne({
        where: { id: input.player1EventId },
        relations: ['eventType'],
      }),
      events.findOne({
        where: { id: input.player2EventId },
        relations: ['eventType'],
      }),
    ]);

    if (!player1Event) {
      throw new NotFoundException(
        `GameEvent ${input.player1EventId} not found`,
      );
    }
    if (!player2Event) {
      throw new NotFoundException(
        `GameEvent ${input.player2EventId} not found`,
      );
    }

    // Both players must have positions
    if (!player1Event.position || !player2Event.position) {
      throw new BadRequestException('Both players must have positions to swap');
    }

    const swapEventType = this.coreService.getEventTypeByName('POSITION_SWAP');

    // insert, not save: a reused client ID must fail, not overwrite.
    // First POSITION_SWAP: player 1 gets player 2's position.
    const swap1 = events.create({
      id: input.swap1EventId,
      gameId: ctx.gameId,
      gameTeamId: input.gameTeamId,
      eventTypeId: swapEventType.id,
      playerId: player1Event.playerId,
      externalPlayerName: player1Event.externalPlayerName,
      externalPlayerNumber: player1Event.externalPlayerNumber,
      recordedByUserId: ctx.recordedByUserId,
      period: input.period,
      periodSecond: input.periodSecond,
      occurredAt: ctx.occurredAt,
      position: player2Event.position,
    });
    await events.insert(swap1);

    // Second POSITION_SWAP: player 2 gets player 1's position, linked to first.
    const swap2 = events.create({
      id: input.swap2EventId,
      gameId: ctx.gameId,
      gameTeamId: input.gameTeamId,
      eventTypeId: swapEventType.id,
      playerId: player2Event.playerId,
      externalPlayerName: player2Event.externalPlayerName,
      externalPlayerNumber: player2Event.externalPlayerNumber,
      recordedByUserId: ctx.recordedByUserId,
      period: input.period,
      periodSecond: input.periodSecond,
      occurredAt: ctx.occurredAt,
      position: player1Event.position,
      parentEventId: swap1.id,
    });
    await events.insert(swap2);

    return [swap1, swap2];
  }

  /**
   * Delete a position swap event pair
   * @param gameEventId - ID of either swap event
   */
  async deletePositionSwap(gameEventId: string): Promise<boolean> {
    const gameEvent = await this.gameEventsRepository.findOne({
      where: { id: gameEventId },
      relations: ['eventType', 'childEvents', 'parentEvent'],
    });

    if (!gameEvent) {
      throw new NotFoundException(`GameEvent ${gameEventId} not found`);
    }

    if (gameEvent.eventType.name !== 'POSITION_SWAP') {
      throw new BadRequestException(
        'Can only delete POSITION_SWAP events with this method',
      );
    }

    // Store gameId before deletion
    const gameId = gameEvent.gameId;

    // Position swaps come in pairs - find both
    let swap1: GameEvent | null = null;
    let swap2: GameEvent | null = null;

    if (gameEvent.parentEventId) {
      // This is the child swap, find the parent
      swap2 = gameEvent;
      swap1 = await this.gameEventsRepository.findOne({
        where: { id: gameEvent.parentEventId },
        relations: ['eventType'],
      });
    } else {
      // This is the parent swap, find the child
      swap1 = gameEvent;
      swap2 = await this.gameEventsRepository.findOne({
        where: { parentEventId: gameEvent.id },
        relations: ['eventType'],
      });
    }

    // remove() clears the ids on the entities it is given
    const deletedIds = [swap2, swap1].flatMap((e) => (e ? [e.id] : []));

    // Delete both events (child first due to foreign key)
    if (swap2) {
      await this.gameEventsRepository.remove(swap2);
    }
    if (swap1) {
      await this.gameEventsRepository.remove(swap1);
    }

    await this.coreService.publishDeletedEvents(gameId, deletedIds);

    return true;
  }

  /**
   * Find all events that depend on a given event.
   * Dependencies are determined by:
   * - Child events (e.g., assists linked to goals via parentEventId)
   * - Same player involved + occurs after the given event
   * - In the same game team
   *
   * Special handling:
   * - For goals: includes child events (assists)
   * - For assists found as player-based dependents: includes the parent goal
   */
  async findDependentEvents(
    gameEventId: string,
  ): Promise<DependentEventsResult> {
    const sourceEvent = await this.gameEventsRepository.findOne({
      where: { id: gameEventId },
      relations: [
        'eventType',
        'gameTeam',
        'gameTeam.team',
        'childEvents',
        'childEvents.eventType',
      ],
    });

    if (!sourceEvent) {
      throw new NotFoundException(`GameEvent ${gameEventId} not found`);
    }

    // Track dependent events by ID to avoid duplicates
    const dependentEventsMap = new Map<string, DependentEvent>();

    // Helper to get player name
    const getPlayerName = async (
      playerId?: string,
      externalPlayerName?: string,
    ): Promise<string> => {
      if (externalPlayerName) return externalPlayerName;
      if (!playerId) return 'Unknown';

      const team = sourceEvent.gameTeam?.team;
      if (team) {
        const fullTeam = await this.teamsRepository.findOne({
          where: { id: team.id },
          relations: ['teamMembers', 'teamMembers.user', 'teamMembers.roles'],
        });
        // Find the team member with PLAYER role matching the playerId
        const teamMember = fullTeam?.teamMembers?.find(
          (tm: { userId: string; roles?: { role: string }[] }) =>
            tm.userId === playerId &&
            tm.roles?.some((r) => r.role === 'PLAYER'),
        );
        if (teamMember?.user) {
          const fullName = `${teamMember.user.firstName || ''} ${
            teamMember.user.lastName || ''
          }`.trim();
          return fullName || teamMember.user.email || 'Unknown';
        }
      }
      return 'Unknown';
    };

    // Helper to build description
    const getDescription = (eventTypeName: string): string => {
      switch (eventTypeName) {
        case 'GOAL':
          return 'Goal scored';
        case 'ASSIST':
          return 'Assist';
        case 'SUBSTITUTION_OUT':
          return 'Substituted out';
        case 'SUBSTITUTION_IN':
          return 'Substituted in';
        case 'POSITION_SWAP':
          return 'Position swap';
        case 'POSITION_CHANGE':
          return 'Position change';
        case 'GAME_ROSTER':
          return 'In the lineup for the next half';
        default:
          return eventTypeName;
      }
    };

    // Helper to add event to dependents map
    const addDependentEvent = async (event: GameEvent): Promise<void> => {
      if (dependentEventsMap.has(event.id)) return;
      if (event.id === gameEventId) return;

      const playerName = await getPlayerName(
        event.playerId,
        event.externalPlayerName,
      );

      dependentEventsMap.set(event.id, {
        id: event.id,
        eventType: event.eventType.name,
        period: event.period,
        periodSecond: event.periodSecond,
        playerName,
        description: getDescription(event.eventType.name),
      });
    };

    // The other half of a substitution or swap is the same action, not a
    // dependent: deleting either half already deletes both.
    const isOtherHalf = (child: GameEvent): boolean => {
      const source = sourceEvent.eventType.name;
      const childType = child.eventType.name;
      return (
        (source === 'SUBSTITUTION_OUT' && childType === 'SUBSTITUTION_IN') ||
        (source === 'POSITION_SWAP' && childType === 'POSITION_SWAP')
      );
    };

    // 1. Add child events (e.g., assists for goals)
    if (sourceEvent.childEvents?.length > 0) {
      for (const child of sourceEvent.childEvents) {
        if (isOtherHalf(child)) continue;
        await addDependentEvent(child);
      }
    }

    // 2. Find player-based dependents (same player, later time)
    const playerIds: string[] = [];
    const externalPlayerNames: string[] = [];

    // For substitution, we care about the player entering (they have future events)
    if (sourceEvent.eventType.name === 'SUBSTITUTION_OUT') {
      // The player going out won't have future events, but we need to check
      // if there's a linked SUB_IN and that player's future events
      const linkedSubIn = await this.gameEventsRepository.findOne({
        where: { parentEventId: sourceEvent.id },
      });
      if (linkedSubIn) {
        if (linkedSubIn.playerId) playerIds.push(linkedSubIn.playerId);
        if (linkedSubIn.externalPlayerName)
          externalPlayerNames.push(linkedSubIn.externalPlayerName);
      }
    } else if (sourceEvent.eventType.name === 'SUBSTITUTION_IN') {
      // The player coming in - check their future events
      if (sourceEvent.playerId) playerIds.push(sourceEvent.playerId);
      if (sourceEvent.externalPlayerName)
        externalPlayerNames.push(sourceEvent.externalPlayerName);
    } else if (sourceEvent.eventType.name === 'POSITION_SWAP') {
      // For position swaps, both players involved could have future events
      if (sourceEvent.playerId) playerIds.push(sourceEvent.playerId);
      if (sourceEvent.externalPlayerName)
        externalPlayerNames.push(sourceEvent.externalPlayerName);

      // Find the paired swap event
      const pairedSwap = await this.gameEventsRepository.findOne({
        where: sourceEvent.parentEventId
          ? { id: sourceEvent.parentEventId }
          : { parentEventId: sourceEvent.id },
      });
      if (pairedSwap) {
        if (pairedSwap.playerId) playerIds.push(pairedSwap.playerId);
        if (pairedSwap.externalPlayerName)
          externalPlayerNames.push(pairedSwap.externalPlayerName);
      }
    } else if (sourceEvent.eventType.name !== 'GOAL') {
      // Nothing the scorer does later depends on the goal, so a goal only
      // takes its assist (a child event) with it.
      if (sourceEvent.playerId) playerIds.push(sourceEvent.playerId);
      if (sourceEvent.externalPlayerName)
        externalPlayerNames.push(sourceEvent.externalPlayerName);
    }

    // If we have players to track, find their future events
    if (playerIds.length > 0 || externalPlayerNames.length > 0) {
      const sourcePeriod = sourceEvent.period || '1';
      const sourcePeriodSeconds = sourceEvent.periodSecond;

      // Get all events for the same game team
      const allEvents = await this.gameEventsRepository.find({
        where: { gameTeamId: sourceEvent.gameTeamId },
        relations: ['eventType', 'parentEvent', 'parentEvent.eventType'],
        order: { period: 'ASC', periodSecond: 'ASC' },
      });

      // Helper to check if event B is after event A (period-relative comparison)
      const isEventAfter = (
        eventPeriod: string | undefined,
        eventPeriodSeconds: number,
        sourcePeriod: string,
        sourcePeriodSeconds: number,
      ): boolean => {
        const ePeriod = eventPeriod || '1';
        // Compare periods first (alphabetical works for "1", "2", "OT1", "OT2")
        if (ePeriod > sourcePeriod) return true;
        if (ePeriod < sourcePeriod) return false;
        // Same period - compare seconds
        return eventPeriodSeconds > sourcePeriodSeconds;
      };

      for (const event of allEvents) {
        // Skip the source event itself
        if (event.id === gameEventId) continue;

        // Skip events that are direct children (already handled above)
        if (event.parentEventId === gameEventId) continue;

        // Skip if source event is a child of this event
        if (sourceEvent.parentEventId === event.id) continue;

        // Check if this event is after the source event
        if (
          !isEventAfter(
            event.period,
            event.periodSecond,
            sourcePeriod,
            sourcePeriodSeconds,
          )
        )
          continue;

        // Check if this event involves one of our players
        const involvesPlayer =
          (event.playerId && playerIds.includes(event.playerId)) ||
          (event.externalPlayerName &&
            externalPlayerNames.includes(event.externalPlayerName));

        if (!involvesPlayer) continue;

        // Add this event as a dependent
        await addDependentEvent(event);

        // Note: For assists, we only delete the assist itself, not the parent goal.
        // The goal still happened - we just lose the assist record.
      }
    }

    // Convert map to array and sort by game time (period, then periodSecond)
    const dependentEvents = Array.from(dependentEventsMap.values()).sort(
      (a, b) => {
        const periodA = a.period || '1';
        const periodB = b.period || '1';
        if (periodA !== periodB) {
          return periodA.localeCompare(periodB);
        }
        return a.periodSecond - b.periodSecond;
      },
    );

    const count = dependentEvents.length;
    let warningMessage: string | undefined;

    if (count > 0) {
      const hasAssists = dependentEvents.some((e) => e.eventType === 'ASSIST');

      if (sourceEvent.eventType.name === 'GOAL') {
        warningMessage = 'The assist on this goal will also be deleted.';
      } else if (hasAssists) {
        const assistCount = dependentEvents.filter(
          (e) => e.eventType === 'ASSIST',
        ).length;
        warningMessage = `This action will also delete ${count} dependent event${
          count > 1 ? 's' : ''
        }. Note: ${assistCount} assist${
          assistCount > 1 ? 's' : ''
        } will be removed but the associated goal${
          assistCount > 1 ? 's' : ''
        } will remain.`;
      } else {
        warningMessage = `This action will also delete ${count} dependent event${
          count > 1 ? 's' : ''
        } for this player that occurred after this event.`;
      }
    }

    return {
      dependentEvents,
      count,
      canDelete: true, // Always allow deletion, but with warning
      warningMessage,
    };
  }

  /**
   * Delete an event and all its dependent events (cascade delete)
   */
  async deleteEventWithCascade(
    gameEventId: string,
    eventType: 'goal' | 'substitution' | 'position_swap' | 'starter_entry',
  ): Promise<boolean> {
    // First, find all dependent events
    const { dependentEvents } = await this.findDependentEvents(gameEventId);

    // Track which events have been deleted to avoid double-deletion
    const deletedIds = new Set<string>();

    // Delete dependent events in reverse chronological order (latest first)
    const sortedDependents = [...dependentEvents].sort((a, b) => {
      const periodA = a.period || '1';
      const periodB = b.period || '1';
      if (periodA !== periodB) {
        return periodB.localeCompare(periodA); // Descending order
      }
      return b.periodSecond - a.periodSecond; // Descending order
    });

    for (const dep of sortedDependents) {
      // Skip if already deleted
      if (deletedIds.has(dep.id)) continue;

      // Determine the type of event and delete appropriately
      const depEvent = await this.gameEventsRepository.findOne({
        where: { id: dep.id },
        relations: ['eventType'],
      });

      if (!depEvent) continue;

      const depEventType = depEvent.eventType.name;

      if (depEventType === 'GOAL') {
        await this.goalService.deleteGoal(dep.id);
        deletedIds.add(dep.id);
      } else if (
        depEventType === 'SUBSTITUTION_OUT' ||
        depEventType === 'SUBSTITUTION_IN'
      ) {
        // Check if it's a starter entry (period 1, second 0, no parent)
        if (
          depEventType === 'SUBSTITUTION_IN' &&
          depEvent.period === '1' &&
          depEvent.periodSecond === 0 &&
          !depEvent.parentEventId
        ) {
          await this.substitutionService.deleteStarterEntry(dep.id);
        } else {
          await this.substitutionService.deleteSubstitution(dep.id);
        }
        deletedIds.add(dep.id);
      } else if (depEventType === 'POSITION_SWAP') {
        await this.deletePositionSwap(dep.id);
        deletedIds.add(dep.id);
      } else if (depEventType === 'ASSIST') {
        // Delete just the assist - the goal remains but without an assist record
        await this.gameEventsRepository.delete(dep.id);
        await this.coreService.publishDeletedEvents(depEvent.gameId, [dep.id]);
        deletedIds.add(dep.id);
      } else if (
        depEventType === 'POSITION_CHANGE' ||
        depEventType === 'GAME_ROSTER'
      ) {
        // Left behind, these would keep the player on the field
        await this.gameEventsRepository.delete(dep.id);
        await this.coreService.publishDeletedEvents(depEvent.gameId, [dep.id]);
        deletedIds.add(dep.id);
      }
    }

    // Now delete the original event
    switch (eventType) {
      case 'goal':
        return this.goalService.deleteGoal(gameEventId);
      case 'substitution':
        return this.substitutionService.deleteSubstitution(gameEventId);
      case 'position_swap':
        return this.deletePositionSwap(gameEventId);
      case 'starter_entry':
        return this.substitutionService.deleteStarterEntry(gameEventId);
    }
  }

  /**
   * Resolve an event conflict by either:
   * - Keeping only the selected event and deleting others (keepAll = false)
   * - Keeping all events as valid (keepAll = true) - clears conflictId from all
   */
  async resolveEventConflict(
    conflictId: string,
    selectedEventId: string,
    keepAll?: boolean,
  ): Promise<GameEvent> {
    // Find all events with this conflictId
    const conflictingEvents = await this.gameEventsRepository.find({
      where: { conflictId },
      relations: ['eventType', 'gameTeam', 'childEvents'],
    });

    if (conflictingEvents.length === 0) {
      throw new NotFoundException(
        `No events found with conflict ID: ${conflictId}`,
      );
    }

    const selectedEvent = conflictingEvents.find(
      (e) => e.id === selectedEventId,
    );
    if (!selectedEvent) {
      throw new BadRequestException(
        `Selected event ${selectedEventId} not found in conflict ${conflictId}`,
      );
    }

    const gameId = selectedEvent.gameId;

    if (keepAll) {
      // Keep all events as valid - just clear the conflictId
      for (const event of conflictingEvents) {
        await this.gameEventsRepository.update(
          { id: event.id },
          { conflictId: null },
        );
      }

      // Notify subscribers that conflict is resolved
      await this.coreService.publishGameEvent(gameId, GameEventAction.UPDATED);
    } else {
      // Keep only the selected event, delete others
      const eventsToDelete = conflictingEvents.filter(
        (e) => e.id !== selectedEventId,
      );

      for (const event of eventsToDelete) {
        // For goals, use deleteGoal to handle score decrement and child events
        if (event.eventType.name === 'GOAL') {
          await this.goalService.deleteGoal(event.id);
        } else {
          // For other event types, delete directly
          const deletedIds = [event, ...(event.childEvents ?? [])].map(
            (e) => e.id,
          );
          if (event.childEvents?.length > 0) {
            await this.gameEventsRepository.remove(event.childEvents);
          }
          await this.gameEventsRepository.remove(event);
          await this.coreService.publishDeletedEvents(gameId, deletedIds);
        }
      }

      // Clear conflictId from the selected event
      await this.gameEventsRepository.update(
        { id: selectedEventId },
        { conflictId: null },
      );
    }

    // Return base entity - field resolvers handle relation loading on-demand
    // Re-fetch to get the updated state (conflictId cleared)
    const updatedEvent = await this.gameEventsRepository.findOne({
      where: { id: selectedEventId },
    });

    if (!updatedEvent) {
      throw new NotFoundException(`GameEvent ${selectedEventId} not found`);
    }

    return updatedEvent;
  }
}
