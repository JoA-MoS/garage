import { randomUUID } from 'crypto';

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import { GameEvent } from '../../../entities/game-event.entity';
import { RecordGoalInput } from '../dto/record-goal.input';
import { UpdateGoalInput } from '../dto/update-goal.input';
import { GameEventAction } from '../dto/game-event-subscription.output';
import {
  assertClientUuid,
  resolveOccurredAt,
} from '../utils/client-action.util';

import { EventCoreService } from './event-core.service';
import { ActionReceiptService } from './action-receipt.service';

/** What recordGoal's first application decided, for post-commit publishing. */
type RecordGoalOutcome =
  | { kind: 'duplicate'; goal: GameEvent }
  | { kind: 'created'; goal: GameEvent; conflictId?: string };

/**
 * Changes who an event belongs to. An event has either a roster player or an
 * external one, never both, so setting one clears the other. Undefined
 * fields are left as they are.
 */
function applyPlayerUpdate(
  event: GameEvent,
  update: { playerId?: string; externalName?: string; externalNumber?: string },
): void {
  // The columns are nullable, but typed as optional: TypeORM ignores
  // undefined on save, so clearing one takes null.
  const player = event as {
    playerId?: string | null;
    externalPlayerName?: string | null;
    externalPlayerNumber?: string | null;
  };
  if (update.playerId) {
    player.playerId = update.playerId;
    player.externalPlayerName = null;
    player.externalPlayerNumber = null;
    return;
  }
  if (update.externalName || update.playerId !== undefined) {
    player.playerId = null;
  }
  if (update.externalName !== undefined) {
    player.externalPlayerName = update.externalName || null;
  }
  if (update.externalNumber !== undefined) {
    player.externalPlayerNumber = update.externalNumber || null;
  }
}

/**
 * Service responsible for goal recording and management operations.
 * Handles recording, updating, and deleting goals (with assists).
 */
@Injectable()
export class GoalService {
  constructor(
    private readonly coreService: EventCoreService,
    private readonly receipts: ActionReceiptService,
  ) {}

  private get gameEventsRepository() {
    return this.coreService.gameEventsRepository;
  }

  /**
   * Record a goal (and its assist). Creates GOAL plus an optional linked
   * ASSIST in one transaction.
   *
   * Duplicate/conflict detection is unchanged: a same-scorer goal within
   * the window returns the existing goal; a different-scorer goal is
   * created and flagged. It runs inside `apply`, so with `actionId` a retry
   * replays the original outcome instead of being judged against itself.
   */
  async recordGoal(
    input: RecordGoalInput,
    recordedByUserId: string,
  ): Promise<GameEvent> {
    assertClientUuid(input.goalEventId, 'goalEventId');
    assertClientUuid(input.assistEventId, 'assistEventId');
    const occurredAt = resolveOccurredAt(input.occurredAt);
    const gameTeam = await this.coreService.getGameTeam(input.gameTeamId);

    const { result: outcome, replayed } =
      await this.receipts.applyOnce<RecordGoalOutcome>(
        {
          actionId: input.actionId,
          gameId: gameTeam.gameId,
          recordedByUserId,
          kind: 'recordGoal',
        },
        {
          apply: async (manager) => {
            const events = manager.getRepository(GameEvent);

            const detection =
              await this.coreService.checkForDuplicateOrConflict(
                input.gameTeamId,
                'GOAL',
                input.scorerId,
                input.externalScorerName,
                input.period,
                input.periodSecond,
              );

            // Duplicate: nothing is written; the receipt points at the
            // existing goal so a retry returns it too.
            if (detection.isDuplicate && detection.existingEvent) {
              return {
                result: { kind: 'duplicate', goal: detection.existingEvent },
                eventIds: [detection.existingEvent.id],
              };
            }

            // Conflict: flag the existing goals with a shared conflictId.
            let conflictId: string | undefined;
            if (detection.isConflict && detection.conflictingEvents) {
              conflictId = randomUUID();
              for (const event of detection.conflictingEvents) {
                if (!event.conflictId) {
                  await events.update({ id: event.id }, { conflictId });
                } else {
                  // Use existing conflictId if one exists
                  conflictId = event.conflictId;
                }
              }
            }

            // insert, not save: a reused client ID must fail, not overwrite.
            const goal = events.create({
              id: input.goalEventId,
              gameId: gameTeam.gameId,
              gameTeamId: input.gameTeamId,
              eventTypeId: this.coreService.getEventTypeByName('GOAL').id,
              playerId: input.scorerId,
              externalPlayerName: input.externalScorerName,
              externalPlayerNumber: input.externalScorerNumber,
              recordedByUserId,
              period: input.period,
              periodSecond: input.periodSecond,
              occurredAt,
              conflictId,
            });
            await events.insert(goal);
            const eventIds = [goal.id];

            if (input.assisterId || input.externalAssisterName) {
              const assist = events.create({
                id: input.assistEventId,
                gameId: gameTeam.gameId,
                gameTeamId: input.gameTeamId,
                eventTypeId: this.coreService.getEventTypeByName('ASSIST').id,
                playerId: input.assisterId,
                externalPlayerName: input.externalAssisterName,
                externalPlayerNumber: input.externalAssisterNumber,
                recordedByUserId,
                period: input.period,
                periodSecond: input.periodSecond,
                occurredAt,
                parentEventId: goal.id,
              });
              await events.insert(assist);
              eventIds.push(assist.id);
            }

            return {
              result: { kind: 'created', goal, conflictId },
              eventIds,
            };
          },
          replay: async (eventIds) => {
            const [goal] = await this.receipts.loadEvents(eventIds);
            if (!goal) {
              throw new ConflictException(
                `Action ${input.actionId} was already applied; its events have since been deleted`,
              );
            }
            return { kind: 'created', goal };
          },
        },
      );

    // Publish after commit, never on a replay. Field resolvers handle
    // relation loading for subscribers.
    if (!replayed) {
      await this.publishRecordGoalOutcome(gameTeam.gameId, outcome, input);
    }

    return outcome.goal;
  }

  private async publishRecordGoalOutcome(
    gameId: string,
    outcome: RecordGoalOutcome,
    input: RecordGoalInput,
  ): Promise<void> {
    if (outcome.kind === 'duplicate') {
      // Silent sync - the event already exists
      await this.coreService.publishGameEvent(
        gameId,
        GameEventAction.DUPLICATE_DETECTED,
        outcome.goal,
      );
      return;
    }

    if (outcome.conflictId) {
      // Eager loading is needed to build the conflict info
      const allConflictingEvents = await this.gameEventsRepository.find({
        where: { conflictId: outcome.conflictId },
        relations: ['player', 'recordedByUser'],
      });
      const conflictInfo = this.coreService.buildConflictInfo(
        outcome.conflictId,
        'GOAL',
        input.period,
        input.periodSecond,
        allConflictingEvents,
      );
      await this.coreService.publishGameEvent(
        gameId,
        GameEventAction.CONFLICT_DETECTED,
        outcome.goal,
        undefined,
        conflictInfo,
      );
      return;
    }

    await this.coreService.publishGameEvent(
      gameId,
      GameEventAction.CREATED,
      outcome.goal,
    );
  }

  async updateGoal(input: UpdateGoalInput): Promise<GameEvent> {
    const gameEvent = await this.gameEventsRepository.findOne({
      where: { id: input.gameEventId },
      relations: ['eventType', 'childEvents', 'childEvents.eventType'],
    });

    if (!gameEvent) {
      throw new NotFoundException(`GameEvent ${input.gameEventId} not found`);
    }

    if (gameEvent.eventType.name !== 'GOAL') {
      throw new BadRequestException(
        'Can only update GOAL events with this method',
      );
    }

    // Update goal event fields
    applyPlayerUpdate(gameEvent, {
      playerId: input.scorerId,
      externalName: input.externalScorerName,
      externalNumber: input.externalScorerNumber,
    });
    if (input.period !== undefined) {
      gameEvent.period = input.period;
    }
    if (input.periodSecond !== undefined) {
      gameEvent.periodSecond = input.periodSecond;
    }

    await this.gameEventsRepository.save(gameEvent);

    // Handle assist event
    const existingAssist = gameEvent.childEvents?.find(
      (e) => e.eventType?.name === 'ASSIST',
    );

    const hasNewAssist = input.assisterId || input.externalAssisterName;
    const shouldClearAssist = input.clearAssist === true;

    if (shouldClearAssist && existingAssist) {
      const { id } = existingAssist;
      await this.gameEventsRepository.remove(existingAssist);
      await this.coreService.publishDeletedEvents(gameEvent.gameId, [id]);
    } else if (existingAssist) {
      applyPlayerUpdate(existingAssist, {
        playerId: input.assisterId,
        externalName: input.externalAssisterName,
        externalNumber: input.externalAssisterNumber,
      });
      // The assist happens with its goal, so it moves whenever the goal does
      existingAssist.period = gameEvent.period;
      existingAssist.periodSecond = gameEvent.periodSecond;
      await this.gameEventsRepository.save(existingAssist);
    } else if (hasNewAssist) {
      // Create new assist
      const assistEventType = this.coreService.getEventTypeByName('ASSIST');
      const assistEvent = this.gameEventsRepository.create({
        gameId: gameEvent.gameId,
        gameTeamId: gameEvent.gameTeamId,
        eventTypeId: assistEventType.id,
        playerId: input.assisterId,
        externalPlayerName: input.externalAssisterName,
        externalPlayerNumber: input.externalAssisterNumber,
        recordedByUserId: gameEvent.recordedByUserId,
        // Copy timing from goal event
        period: gameEvent.period,
        periodSecond: gameEvent.periodSecond,
        parentEventId: gameEvent.id,
      });
      await this.gameEventsRepository.save(assistEvent);
    }

    // Publish the update event - field resolvers handle relation loading for subscribers
    await this.coreService.publishGameEvent(
      gameEvent.gameId,
      GameEventAction.UPDATED,
      gameEvent,
    );

    // Return base entity - field resolvers handle relation loading on-demand
    return gameEvent;
  }

  async deleteGoal(gameEventId: string): Promise<boolean> {
    const gameEvent = await this.gameEventsRepository.findOne({
      where: { id: gameEventId },
      relations: ['eventType', 'childEvents', 'gameTeam'],
    });

    if (!gameEvent) {
      throw new NotFoundException(`GameEvent ${gameEventId} not found`);
    }

    if (gameEvent.eventType.name !== 'GOAL') {
      throw new BadRequestException(
        'Can only delete GOAL events with this method',
      );
    }

    // remove() clears the ids on the entities it is given
    const deletedIds = [
      gameEventId,
      ...(gameEvent.childEvents ?? []).map((e) => e.id),
    ];

    // Delete child events (e.g., ASSIST)
    if (gameEvent.childEvents && gameEvent.childEvents.length > 0) {
      await this.gameEventsRepository.remove(gameEvent.childEvents);
    }

    // Store gameId before removing the event
    const gameId = gameEvent.gameId;

    // Delete the goal event
    await this.gameEventsRepository.remove(gameEvent);

    await this.coreService.publishDeletedEvents(gameId, deletedIds);

    return true;
  }
}
