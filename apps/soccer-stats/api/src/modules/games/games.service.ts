import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import type { PubSub } from 'graphql-subscriptions';
import { groupGames, type GroupedGames } from '@garage/soccer-stats/utils';

import { Game, GameStatus } from '../../entities/game.entity';
import { Team } from '../../entities/team.entity';
import { GameTeam } from '../../entities/game-team.entity';
import { GameFormat } from '../../entities/game-format.entity';
import { GameEvent } from '../../entities/game-event.entity';
import { EventType } from '../../entities/event-type.entity';
import { TeamConfiguration } from '../../entities/team-configuration.entity';
import { TeamMember, TeamRole } from '../../entities/team-member.entity';
import { GameEventsService } from '../game-events/game-events.service';
import {
  GameEventAction,
  GameEventSubscriptionPayload,
} from '../game-events/dto/game-event-subscription.output';
import { createSlimGameEventForSubscription } from '../game-events/utils/subscription-payload.util';
import { ActionReceiptService } from '../game-events/services/action-receipt.service';
import { resolveOccurredAt } from '../game-events/utils/client-action.util';

import { CreateGameInput } from './dto/create-game.input';
import { UpdateGameInput } from './dto/update-game.input';
import { UpdateGameTeamInput } from './dto/update-game-team.input';
import { GameTimingService } from './game-timing.service';

/** Same roles that may import games from a team's calendar. */
const GAME_MANAGE_ROLES = [TeamRole.OWNER, TeamRole.MANAGER, TeamRole.COACH];

/**
 * May run the clock, record events and reopen a game ended by mistake, but not
 * set up, reset, cancel or delete games.
 */
const GAME_TRACK_ROLES = [...GAME_MANAGE_ROLES, TeamRole.GUEST_COACH];

const MANAGE_REFUSED =
  "Only a coach, manager or owner of one of this game's teams can do this";

/** The only `updateGame` fields that running the clock needs. */
const CLOCK_FIELDS: ReadonlySet<string> = new Set<keyof UpdateGameInput>([
  'status',
  'period',
  'periodSecond',
  'pausedAt',
  'actualStart',
  'firstHalfEnd',
  'secondHalfStart',
  'actualEnd',
  'actionId',
  'occurredAt',
]);

/** Statuses that aren't part of running the clock. */
const SETUP_STATUSES: readonly GameStatus[] = [
  GameStatus.SCHEDULED,
  GameStatus.CANCELLED,
];

@Injectable()
export class GamesService {
  private readonly logger = new Logger(GamesService.name);

  constructor(
    @InjectRepository(Game)
    private readonly gameRepository: Repository<Game>,
    @InjectRepository(Team)
    private readonly teamRepository: Repository<Team>,
    @InjectRepository(GameTeam)
    private readonly gameTeamRepository: Repository<GameTeam>,
    @InjectRepository(GameFormat)
    private readonly gameFormatRepository: Repository<GameFormat>,
    @InjectRepository(GameEvent)
    private readonly gameEventRepository: Repository<GameEvent>,
    @InjectRepository(EventType)
    private readonly eventTypeRepository: Repository<EventType>,
    @InjectRepository(TeamConfiguration)
    private readonly teamConfigurationRepository: Repository<TeamConfiguration>,
    @InjectRepository(TeamMember)
    private readonly teamMemberRepository: Repository<TeamMember>,
    @Inject(forwardRef(() => GameEventsService))
    private readonly gameEventsService: GameEventsService,
    private readonly gameTimingService: GameTimingService,
    private readonly receipts: ActionReceiptService,
    @Inject('PUB_SUB') private readonly pubSub: PubSub,
  ) {}

  /**
   * Find all games.
   *
   * IMPORTANT: This method intentionally does NOT eager-load relations.
   * Relations are loaded on-demand via GraphQL field resolvers + DataLoaders.
   * This prevents memory issues when loading games with many events.
   *
   * @see game-fields.resolver.ts for field resolvers
   * @see dataloaders.service.ts for DataLoader implementations
   */
  /** Games involving a team the user is on. */
  async findAllForUser(userId: string): Promise<Game[]> {
    const memberships = await this.teamMemberRepository.find({
      where: { userId, isActive: true },
      select: { id: true, teamId: true },
    });
    const gameTeams = await this.gameTeamRepository.find({
      where: { teamId: In(memberships.map((m) => m.teamId)) },
      select: { id: true, gameId: true },
    });
    return this.gameRepository.find({
      where: { id: In([...new Set(gameTeams.map((gt) => gt.gameId))]) },
    });
  }

  /**
   * Find a game by ID.
   *
   * IMPORTANT: This method intentionally does NOT eager-load relations.
   * Relations are loaded on-demand via GraphQL field resolvers + DataLoaders.
   * This prevents memory issues when loading games with many events.
   *
   * @see game-fields.resolver.ts for field resolvers
   * @see dataloaders.service.ts for DataLoader implementations
   */
  async findOne(id: string): Promise<Game> {
    const game = await this.gameRepository.findOne({
      where: { id },
    });

    if (!game) {
      throw new NotFoundException(`Game with ID ${id} not found`);
    }

    return game;
  }

  async create(
    createGameInput: CreateGameInput,
    recordedByUserId: string,
  ): Promise<Game> {
    // Verify that both teams exist
    const homeTeam = await this.teamRepository.findOne({
      where: { id: createGameInput.homeTeamId },
    });
    const awayTeam = await this.teamRepository.findOne({
      where: { id: createGameInput.awayTeamId },
    });

    if (!homeTeam) {
      throw new NotFoundException(
        `Home team with ID ${createGameInput.homeTeamId} not found`,
      );
    }
    if (!awayTeam) {
      throw new NotFoundException(
        `Away team with ID ${createGameInput.awayTeamId} not found`,
      );
    }

    // Fetch both teams' configurations for defaults
    const homeTeamConfig = await this.teamConfigurationRepository.findOne({
      where: { teamId: createGameInput.homeTeamId },
    });

    const awayTeamConfig = await this.teamConfigurationRepository.findOne({
      where: { teamId: createGameInput.awayTeamId },
    });

    // Verify that the game format exists
    const gameFormat = await this.gameFormatRepository.findOne({
      where: { id: createGameInput.gameFormatId },
    });

    if (!gameFormat) {
      throw new NotFoundException(
        `Game format with ID ${createGameInput.gameFormatId} not found`,
      );
    }

    // A game roster represents the players available for this particular
    // match. Start every active player on each team's bench; coaches can then
    // place starters on the field or remove players who are unavailable.
    const [homeMembers, awayMembers, gameRosterEventType] = await Promise.all([
      this.teamMemberRepository.find({
        where: { teamId: createGameInput.homeTeamId, isActive: true },
        relations: ['roles'],
      }),
      this.teamMemberRepository.find({
        where: { teamId: createGameInput.awayTeamId, isActive: true },
        relations: ['roles'],
      }),
      this.eventTypeRepository.findOne({ where: { name: 'GAME_ROSTER' } }),
    ]);

    if (!gameRosterEventType) {
      throw new NotFoundException('GAME_ROSTER event type not found');
    }

    const creatorRoles = (members: TeamMember[]) =>
      members.find((m) => m.userId === recordedByUserId)?.roles ?? [];
    const isAllowed = [
      ...creatorRoles(homeMembers),
      ...creatorRoles(awayMembers),
    ].some((r) => GAME_MANAGE_ROLES.includes(r.role));
    if (!isAllowed) {
      throw new ForbiddenException(
        'Only a coach, manager or owner of one of the teams can create a game',
      );
    }

    // Create the game with inherited settings from team configuration
    const game = this.gameRepository.create({
      gameFormatId: createGameInput.gameFormatId,
      durationMinutes: createGameInput.duration,
      statsFeatures: homeTeamConfig?.statsFeatures,
    });

    const savedGame = await this.gameRepository.save(game);

    // Create GameTeam relationships with inherited settings from team configurations
    const homeGameTeam = this.gameTeamRepository.create({
      gameId: savedGame.id,
      teamId: createGameInput.homeTeamId,
      teamType: 'home',
      formation: homeTeamConfig?.defaultFormation,
      statsFeatures: homeTeamConfig?.statsFeatures,
    });

    const awayGameTeam = this.gameTeamRepository.create({
      gameId: savedGame.id,
      teamId: createGameInput.awayTeamId,
      teamType: 'away',
      statsFeatures: awayTeamConfig?.statsFeatures,
    });

    await this.gameTeamRepository.save([homeGameTeam, awayGameTeam]);

    const createBenchEntries = (
      gameTeam: GameTeam,
      members: TeamMember[],
    ): GameEvent[] =>
      // Not for a team the creator isn't on: that would let anyone list a
      // team's players by scheduling a game against it. Its own coach can add
      // them.
      (creatorRoles(members).length > 0 ? members : [])
        .filter((member) =>
          member.roles?.some((role) => role.role === TeamRole.PLAYER),
        )
        .map((member) =>
          this.gameEventRepository.create({
            gameId: savedGame.id,
            gameTeamId: gameTeam.id,
            eventTypeId: gameRosterEventType.id,
            playerId: member.userId,
            recordedByUserId,
            period: '1',
            periodSecond: 0,
            position: null,
          }),
        );

    const benchEntries = [
      ...createBenchEntries(homeGameTeam, homeMembers),
      ...createBenchEntries(awayGameTeam, awayMembers),
    ];

    if (benchEntries.length > 0) {
      await this.gameEventRepository.save(benchEntries);
    }

    return this.findOne(savedGame.id);
  }

  /**
   * Update a game: fields, status transitions (which create period events),
   * and pause/resume (stoppage events).
   *
   * Outbox support: with `actionId`, a retry returns the current game
   * without applying again. The receipt commits only after every write
   * succeeded, so retries are safe. The writes themselves span several
   * services and are not one transaction: a failure part-way can still leave
   * partial rows, as before (see docs/event-outbox.md).
   */
  async update(
    id: string,
    updateGameInput: UpdateGameInput,
    userId?: string,
  ): Promise<Game> {
    if (!updateGameInput.actionId) {
      return this.applyUpdate(id, updateGameInput, userId);
    }
    if (!userId) {
      throw new BadRequestException('actionId requires an authenticated user');
    }
    const { result } = await this.receipts.applyOnce(
      {
        actionId: updateGameInput.actionId,
        gameId: id,
        recordedByUserId: userId,
        kind: 'updateGame',
      },
      {
        apply: async () => ({
          result: await this.applyUpdate(id, updateGameInput, userId),
          eventIds: [],
        }),
        replay: () => this.findOne(id),
      },
    );
    return result;
  }

  private async applyUpdate(
    id: string,
    updateGameInput: UpdateGameInput,
    userId?: string,
  ): Promise<Game> {
    const occurredAt = resolveOccurredAt(updateGameInput.occurredAt);

    // Handle resetGame flag - reset to SCHEDULED and clear timing
    if (updateGameInput.resetGame) {
      if (updateGameInput.clearEvents) {
        // Clear ALL game events
        await this.gameEventRepository
          .createQueryBuilder()
          .delete()
          .where('gameId = :gameId', { gameId: id })
          .execute();
      } else {
        // Clear only timing events (event-based timing model)
        const timingEventTypes = await this.eventTypeRepository.find({
          where: [
            { name: 'PERIOD_START' },
            { name: 'PERIOD_END' },
            { name: 'STOPPAGE_START' },
            { name: 'STOPPAGE_END' },
          ],
        });
        const timingEventTypeIds = timingEventTypes.map((et) => et.id);

        if (timingEventTypeIds.length > 0) {
          await this.gameEventRepository
            .createQueryBuilder()
            .delete()
            .where('gameId = :gameId', { gameId: id })
            .andWhere('eventTypeId IN (:...timingEventTypeIds)', {
              timingEventTypeIds,
            })
            .execute();
        }
      }

      // Reset status and clear legacy timing columns (kept for backward compatibility)
      await this.gameRepository
        .createQueryBuilder()
        .update(Game)
        .set({
          status: GameStatus.SCHEDULED,
          actualStart: () => 'NULL',
          firstHalfEnd: () => 'NULL',
          secondHalfStart: () => 'NULL',
          actualEnd: () => 'NULL',
          pausedAt: () => 'NULL',
        })
        .where('id = :id', { id })
        .execute();
      return this.findOne(id);
    }

    // Changing the game format is only safe before the game has started -
    // roster size and period config assumptions are baked in once events exist.
    if (updateGameInput.gameFormatId !== undefined) {
      const existingGame = await this.gameRepository.findOne({
        where: { id },
      });
      if (!existingGame) {
        throw new NotFoundException(`Game with ID ${id} not found`);
      }
      if (existingGame.status !== GameStatus.SCHEDULED) {
        throw new BadRequestException(
          'Game format can only be changed while the game is scheduled',
        );
      }
      const newFormat = await this.gameFormatRepository.findOne({
        where: { id: updateGameInput.gameFormatId },
      });
      if (!newFormat) {
        throw new NotFoundException(
          `Game format with ID ${updateGameInput.gameFormatId} not found`,
        );
      }
    }

    // Extract fields that should not be passed directly to entity update
    // Timing fields are now derived from events, not stored as columns
    const {
      homeTeamId: _homeTeamId,
      awayTeamId: _awayTeamId,
      duration,
      resetGame: _resetGame,
      clearEvents: _clearEvents,
      actualStart: _actualStart,
      firstHalfEnd: _firstHalfEnd,
      secondHalfStart: _secondHalfStart,
      actualEnd: _actualEnd,
      pausedAt: inputPausedAt,
      periodSecond: _periodSecond,
      actionId: _actionId,
      occurredAt: _occurredAt,
      period: _period,
      ...gameFields
    } = updateGameInput as Record<string, unknown>;

    // Map duration input to durationMinutes entity field
    const entityFields = {
      ...gameFields,
      ...(duration !== undefined && { durationMinutes: duration as number }),
    };

    // Only update with valid Game entity fields (excludes timing fields).
    // When a gameFormatId change is requested, include a status guard in the
    // WHERE clause to prevent a race condition where the status changes between
    // the earlier check and this update.
    if (Object.keys(entityFields).length > 0) {
      if (updateGameInput.gameFormatId !== undefined) {
        const result = await this.gameRepository
          .createQueryBuilder()
          .update(Game)
          .set(entityFields)
          .where('id = :id AND status = :status', {
            id,
            status: GameStatus.SCHEDULED,
          })
          .execute();
        if (result.affected === 0) {
          throw new BadRequestException(
            'Game format can only be changed while the game is scheduled',
          );
        }
      } else {
        await this.gameRepository.update(id, entityFields);
      }
    }

    // Create timing events based on status changes
    // Pass period-relative time from frontend for consistent timing with displayed timer
    await this.createTimingEventsForStatusChange(
      id,
      updateGameInput.status,
      userId,
      updateGameInput.periodSecond,
      occurredAt,
    );

    // Handle pause/resume via events
    if (inputPausedAt !== undefined) {
      // Validate and normalize pausedAt input
      let normalizedPausedAt: Date | null;
      if (inputPausedAt === null) {
        normalizedPausedAt = null;
      } else if (inputPausedAt instanceof Date) {
        normalizedPausedAt = inputPausedAt;
      } else if (typeof inputPausedAt === 'string') {
        normalizedPausedAt = new Date(inputPausedAt);
        if (isNaN(normalizedPausedAt.getTime())) {
          throw new Error(`Invalid pausedAt date string: ${inputPausedAt}`);
        }
      } else {
        throw new Error(
          `Invalid pausedAt type: expected Date, string, or null, got ${typeof inputPausedAt}`,
        );
      }

      await this.handlePauseResumeEvent(id, normalizedPausedAt, userId, {
        period: updateGameInput.period,
        periodSecond: updateGameInput.periodSecond,
        occurredAt,
      });
    }

    return this.findOne(id);
  }

  /**
   * Refuse unless the user is an active coach, manager or owner of one of the
   * teams playing in the game.
   */
  async assertCanManageGame(gameId: string, userId: string): Promise<void> {
    await this.assertRoleInGame(
      gameId,
      userId,
      GAME_MANAGE_ROLES,
      MANAGE_REFUSED,
    );
  }

  /** Refuse unless the user is on one of the teams playing, in any role. */
  async assertCanViewGame(gameId: string, userId: string): Promise<void> {
    await this.assertRoleInGame(
      gameId,
      userId,
      Object.values(TeamRole),
      "Only members of one of this game's teams can see it",
    );
  }

  /** As assertCanManageGame, but guest coaches may too. */
  async assertCanTrackGame(gameId: string, userId: string): Promise<void> {
    await this.assertRoleInGame(
      gameId,
      userId,
      GAME_TRACK_ROLES,
      "Only a coach, manager or owner of one of this game's teams can track it",
    );
  }

  /**
   * Clock changes need tracking access; anything else, such as a reset or
   * cancelling, more.
   */
  async assertCanUpdateGame(
    gameId: string,
    input: UpdateGameInput,
    userId: string,
  ): Promise<void> {
    const clockOnly =
      !(input.status && SETUP_STATUSES.includes(input.status)) &&
      Object.entries(input).every(
        ([field, value]) => value === undefined || CLOCK_FIELDS.has(field),
      );
    await (clockOnly
      ? this.assertCanTrackGame(gameId, userId)
      : this.assertCanManageGame(gameId, userId));
  }

  private async assertRoleInGame(
    gameId: string,
    userId: string,
    allowed: TeamRole[],
    refusal: string,
  ): Promise<void> {
    const game = await this.gameRepository.findOne({
      where: { id: gameId },
      relations: ['teams'],
    });
    if (!game) {
      throw new NotFoundException(`Game with ID ${gameId} not found`);
    }
    await this.assertRoleInTeams(game.teams, userId, allowed, refusal);
  }

  private async assertRoleInTeams(
    gameTeams: GameTeam[] | undefined,
    userId: string,
    allowed: TeamRole[],
    refusal: string,
  ): Promise<void> {
    const memberships = await this.teamMemberRepository.find({
      where: {
        userId,
        teamId: In((gameTeams ?? []).map((t) => t.teamId)),
        isActive: true,
      },
      relations: ['roles'],
    });
    const isAllowed = memberships.some((m) =>
      m.roles?.some((r) => allowed.includes(r.role)),
    );
    if (!isAllowed) {
      throw new ForbiddenException(refusal);
    }
  }

  /** Delete a game. Checks that the user can manage it. */
  async remove(id: string, userId: string): Promise<boolean> {
    const game = await this.gameRepository.findOne({
      where: { id },
      relations: ['teams'],
    });
    if (!game) {
      return false;
    }

    await this.assertRoleInTeams(
      game.teams,
      userId,
      GAME_MANAGE_ROLES,
      MANAGE_REFUSED,
    );

    const result = await this.gameRepository.delete(id);
    return (result.affected ?? 0) > 0;
  }

  /**
   * Update a GameTeam's settings (formation, stats tracking level, etc.)
   *
   * Returns the base entity without eager-loaded relations.
   * GraphQL field resolvers + DataLoaders handle relation loading on-demand.
   *
   * @see game-team.resolver.ts for field resolvers
   */
  async updateGameTeam(
    gameTeamId: string,
    updateGameTeamInput: UpdateGameTeamInput,
    userId: string,
  ): Promise<GameTeam> {
    const gameTeam = await this.gameTeamRepository.findOne({
      where: { id: gameTeamId },
    });

    if (!gameTeam) {
      throw new NotFoundException(`GameTeam with ID ${gameTeamId} not found`);
    }
    await this.assertCanManageGame(gameTeam.gameId, userId);

    // Update only provided fields
    if (updateGameTeamInput.formation !== undefined) {
      gameTeam.formation = updateGameTeamInput.formation;
    }
    if (updateGameTeamInput.statsFeatures !== undefined) {
      gameTeam.statsFeatures = updateGameTeamInput.statsFeatures;
    }
    if (updateGameTeamInput.tacticalNotes !== undefined) {
      gameTeam.tacticalNotes = updateGameTeamInput.tacticalNotes;
    }

    // Save and return - field resolvers handle any requested relations
    return this.gameTeamRepository.save(gameTeam);
  }

  /**
   * Games involving any of the teams, for the `my` query's lists.
   *
   * Grouped and ordered by the same rules as the UI's game lists (see
   * groupGames), so the dashboard and the lists agree. In particular,
   * scheduled games that were never played don't count as upcoming.
   */
  async findByTeamIds(
    teamIds: string[],
    group: keyof GroupedGames<Game>,
    statuses: GameStatus[],
    limit?: number,
  ): Promise<Game[]> {
    if (teamIds.length === 0) {
      return [];
    }

    // Find game IDs that involve any of the teams
    const gameTeams = await this.gameTeamRepository.find({
      where: { teamId: In(teamIds) },
      select: ['gameId'],
    });

    const gameIds = [...new Set(gameTeams.map((gt) => gt.gameId))];

    if (gameIds.length === 0) {
      return [];
    }

    // Order on the few columns that decide it, then load only those games.
    const candidates = await this.gameRepository.find({
      where: { id: In(gameIds), status: In(statuses) },
      select: ['id', 'status', 'scheduledStart', 'createdAt'],
    });
    const orderedIds = groupGames(candidates)
      [group].slice(0, limit ?? undefined)
      .map((game) => game.id);

    if (orderedIds.length === 0) {
      return [];
    }

    const games = await this.gameRepository.find({
      where: { id: In(orderedIds) },
      relations: ['format', 'teams', 'teams.team'],
    });
    const gamesById = new Map(games.map((game) => [game.id, game]));
    return orderedIds
      .map((id) => gamesById.get(id))
      .filter((game): game is Game => game !== undefined);
  }

  /**
   * Creates timing events based on game status changes.
   * This replaces direct column updates with event-based timing.
   *
   * @param providedPeriodSecond - Optional period-relative seconds from frontend for the status change.
   *                              Used to ensure consistent timing between frontend timer and events.
   * @throws Error if required event types are not found in the database
   * @throws Error if userId is not provided for status changes that create timing events
   */
  private async createTimingEventsForStatusChange(
    gameId: string,
    status?: GameStatus,
    userId?: string,
    providedPeriodSecond?: number,
    occurredAt?: Date,
  ): Promise<void> {
    if (!status) return;

    // Validate userId is provided for status changes that create timing events
    const statusesRequiringEvents: GameStatus[] = [
      GameStatus.FIRST_HALF,
      GameStatus.HALFTIME,
      GameStatus.SECOND_HALF,
      GameStatus.COMPLETED,
    ];
    if (statusesRequiringEvents.includes(status) && !userId) {
      throw new Error(
        `Cannot create timing events for status ${status}: userId is required`,
      );
    }

    const requiredEventTypes = ['PERIOD_START', 'PERIOD_END'];

    const eventTypeMap = new Map<string, EventType>();
    const eventTypes = await this.eventTypeRepository.find({
      where: requiredEventTypes.map((name) => ({ name })),
    });
    eventTypes.forEach((et) => eventTypeMap.set(et.name, et));

    // Validate all required event types exist
    const missingTypes = requiredEventTypes.filter(
      (name) => !eventTypeMap.has(name),
    );
    if (missingTypes.length > 0) {
      const errorMsg =
        `Cannot create timing events: missing event types [${missingTypes.join(', ')}]. ` +
        'Database may not be properly seeded.';
      this.logger.error(errorMsg);
      throw new Error(errorMsg);
    }

    // Get home team's gameTeamId for timing events (game-level events use home team)
    const homeGameTeam = await this.gameTeamRepository.findOne({
      where: { gameId, teamType: 'home' },
    });
    if (!homeGameTeam) {
      throw new Error(`Home team not found for game ${gameId}`);
    }

    const createEvent = async (
      eventTypeName: string,
      period: string | undefined,
      periodSecond: number,
      skipPublish = false,
      parentEventId?: string,
    ): Promise<GameEvent> => {
      const eventType = eventTypeMap.get(eventTypeName);
      // This should never happen due to validation above, but TypeScript needs the check
      if (!eventType) {
        throw new Error(
          `Event type ${eventTypeName} not found after validation`,
        );
      }

      // Idempotency check: skip if this event already exists for the game
      // For period events, also check period column matches
      const existingEventQuery = this.gameEventRepository
        .createQueryBuilder('event')
        .where('event.gameId = :gameId', { gameId })
        .andWhere('event.eventTypeId = :eventTypeId', {
          eventTypeId: eventType.id,
        });

      // For PERIOD_START/PERIOD_END, check the specific period
      if (period) {
        existingEventQuery.andWhere('event.period = :period', { period });
      }

      const existingEvent = await existingEventQuery.getOne();
      if (existingEvent) {
        // PERIOD_START events must always have periodSecond: 0
        if (
          eventTypeName === 'PERIOD_START' &&
          existingEvent.periodSecond !== 0
        ) {
          this.logger.warn(
            `[createEvent] Existing PERIOD_START for period ${period} has periodSecond: ${existingEvent.periodSecond}, correcting to 0`,
          );
          existingEvent.periodSecond = 0;
          await this.gameEventRepository.save(existingEvent);
        }

        this.logger.debug(
          `Skipping duplicate ${eventTypeName} event for game ${gameId}` +
            (period ? ` (period ${period})` : ''),
        );
        return existingEvent;
      }

      const event = this.gameEventRepository.create({
        gameId,
        gameTeamId: homeGameTeam.id,
        eventTypeId: eventType.id,
        recordedByUserId: userId,
        period,
        periodSecond,
        parentEventId,
        occurredAt,
      });
      const savedEvent = await this.gameEventRepository.save(event);

      // Fetch the event with relations needed for subscription payload
      // Include childEvents to satisfy GraphQL schema (non-nullable array field)
      const eventWithRelations = await this.gameEventRepository.findOne({
        where: { id: savedEvent.id },
        relations: [
          'eventType',
          'player',
          'recordedByUser',
          'gameTeam',
          'childEvents',
        ],
      });

      // Publish the timing event so all viewers see it in real-time
      // Skip if caller will publish later (e.g., after linking child events)
      if (eventWithRelations && !skipPublish) {
        await this.publishGameEvent(
          gameId,
          GameEventAction.CREATED,
          eventWithRelations,
        );
      }

      return savedEvent;
    };

    // Get all game teams for substitution events
    const gameTeams = await this.gameTeamRepository.find({
      where: { gameId },
    });

    // Get game details for duration calculation
    const game = await this.gameRepository.findOne({
      where: { id: gameId },
      relations: ['format'],
    });

    if (!game) {
      throw new Error(`Game ${gameId} not found`);
    }

    const totalDuration =
      game.durationMinutes ?? game.format?.durationMinutes ?? 90;

    switch (status) {
      case GameStatus.FIRST_HALF: {
        // Game starting: create PERIOD_START (period 1) - no GAME_START wrapper
        // PERIOD_START (period=1) serves as the game start indicator
        // Skip publishing until after starters are linked as children
        const periodStartEvent = await createEvent(
          'PERIOD_START',
          '1', // period 1 (first half)
          0, // periodSecond — period starts at 0
          true, // skipPublish - we'll publish after linking children
        );

        // Link any existing minute 0 SUB_IN events (starters) to PERIOD_START
        // If none exist (new roster flow), create SUB_IN from GAME_ROSTER starters
        for (const gameTeam of gameTeams) {
          const linkedCount =
            await this.gameEventsService.linkFirstHalfStartersToPeriodStart(
              gameTeam.id,
              periodStartEvent.id,
            );

          // If no existing SUB_IN events were linked, create from GAME_ROSTER starters
          if (linkedCount === 0) {
            await this.gameEventsService.createSubInEventsFromRosterStarters(
              gameTeam.id,
              periodStartEvent.id,
              userId!,
            );
          }
        }

        // Publish PERIOD_START with its childEvents (starters)
        const periodStartWithChildren = await this.gameEventRepository.findOne({
          where: { id: periodStartEvent.id },
          relations: [
            'eventType',
            'player',
            'recordedByUser',
            'gameTeam',
            'childEvents',
            'childEvents.eventType',
            'childEvents.player',
          ],
        });
        if (periodStartWithChildren) {
          await this.publishGameEvent(
            gameId,
            GameEventAction.CREATED,
            periodStartWithChildren,
          );
        }
        break;
      }

      case GameStatus.HALFTIME: {
        // First half ending:
        // Use actual game time from frontend (what the user sees on the clock)
        // This ensures players get credit for actual time played including stoppage
        // Frontend sends period-relative time for period 1
        let halftimePeriodSecond: number;

        if (providedPeriodSecond !== undefined) {
          halftimePeriodSecond = providedPeriodSecond;
        } else {
          halftimePeriodSecond =
            await this.gameTimingService.getGameDurationSeconds(
              gameId,
              totalDuration,
            );
        }

        // 1. Create PERIOD_END (period 1) first - will be parent of SUB_OUT events
        // Skip publishing until children are created
        const periodEndEvent = await createEvent(
          'PERIOD_END',
          '1', // period 1 (first half)
          halftimePeriodSecond,
          true, // skipPublish
        );

        // 2. Create SUBSTITUTION_OUT for all on-field players as children of PERIOD_END
        for (const gameTeam of gameTeams) {
          await this.gameEventsService.createSubstitutionOutForAllOnField(
            gameTeam.id,
            '1', // Period 1 (first half)
            halftimePeriodSecond,
            userId!,
            periodEndEvent.id,
          );

          // 2b. Create GAME_ROSTER events for period 2 to pre-populate halftime lineup
          // Uses SUBSTITUTION_OUT children of PERIOD_END to get players who were on field
          await this.gameEventsService.createGameRosterForNextPeriod(
            gameTeam.id,
            '2', // Next period
            userId!,
            periodEndEvent.id,
          );
        }

        // 3. Now publish PERIOD_END with childEvents included
        const periodEndWithChildren = await this.gameEventRepository.findOne({
          where: { id: periodEndEvent.id },
          relations: [
            'eventType',
            'player',
            'recordedByUser',
            'gameTeam',
            'childEvents',
            'childEvents.eventType',
            'childEvents.player',
          ],
        });
        if (periodEndWithChildren) {
          await this.publishGameEvent(
            gameId,
            GameEventAction.CREATED,
            periodEndWithChildren,
          );
        }
        break;
      }

      case GameStatus.SECOND_HALF: {
        // Second half starting:
        // Get halftime timing for lineup check
        const timing = await this.gameTimingService.getGameTiming(gameId);
        this.logger.debug(
          `[SECOND_HALF] timing: actualStart=${timing.actualStart}, ` +
            `firstHalfEnd=${timing.firstHalfEnd}, secondHalfStart=${timing.secondHalfStart}`,
        );

        // Use the configured period duration for second half start time
        // This ensures second half always starts at the correct nominal time
        // (e.g., 45:00 for standard 45-minute halves) regardless of when first half actually ended
        const halftimeMinute =
          game.format?.periodDurationMinutes ?? Math.floor(totalDuration / 2);

        this.logger.debug(
          `[SECOND_HALF] halftimeMinute=${halftimeMinute} (totalDuration=${totalDuration})`,
        );

        // 1. Create PERIOD_START (period 2) first - will be parent of SUB_IN events
        // Skip publishing until children are linked/created
        const periodStartEvent = await createEvent(
          'PERIOD_START',
          '2', // period 2 (second half)
          0, // periodSecond — period starts at 0
          true, // skipPublish
        );

        // 2. Link orphan SUB_INs and/or create from GAME_ROSTER per team
        // If linkOrphan finds events (coach set explicit halftime lineup), skip GAME_ROSTER conversion
        // to avoid duplicates. Otherwise, fall through to GAME_ROSTER → SUB_IN conversion.
        for (const gameTeam of gameTeams) {
          const linked =
            await this.gameEventsService.linkOrphanSubInsToSecondHalfPeriodStart(
              gameId,
              gameTeam.id,
              halftimeMinute,
              periodStartEvent.id,
            );

          if (linked > 0) {
            // Coach's explicit halftime lineup takes priority — skip GAME_ROSTER conversion
            this.logger.debug(
              `[SECOND_HALF] Linked ${linked} orphan SUB_INs for gameTeam ${gameTeam.id}, ` +
                `skipping GAME_ROSTER conversion`,
            );
            continue;
          }

          // No orphan SUB_INs — convert GAME_ROSTER events to SUB_IN events
          const created =
            await this.gameEventsService.createSubInEventsFromRosterStarters(
              gameTeam.id,
              periodStartEvent.id,
              userId!,
              '2', // period 2 (second half)
            );

          // Fallback: If no GAME_ROSTER events were converted (legacy games or failed halftime),
          // use the old method that copies from SUB_OUT events
          if (created === 0) {
            this.logger.warn(
              `[SECOND_HALF] No GAME_ROSTER events found for period 2, gameTeam ${gameTeam.id}. ` +
                `Falling back to legacy ensureSecondHalfLineupExists. ` +
                `This may indicate GAME_ROSTER creation failed at halftime.`,
            );
            await this.gameEventsService.ensureSecondHalfLineupExists(
              gameTeam.id,
              halftimeMinute,
              userId!,
              periodStartEvent.id,
            );
          }
        }

        // 4. Now publish PERIOD_START with childEvents included
        const periodStartWithChildren = await this.gameEventRepository.findOne({
          where: { id: periodStartEvent.id },
          relations: [
            'eventType',
            'player',
            'recordedByUser',
            'gameTeam',
            'childEvents',
            'childEvents.eventType',
            'childEvents.player',
          ],
        });
        if (periodStartWithChildren) {
          await this.publishGameEvent(
            gameId,
            GameEventAction.CREATED,
            periodStartWithChildren,
          );
        }
        break;
      }

      case GameStatus.COMPLETED: {
        // Game ending:
        // Determine final period from game format (e.g., 2 for halves, 4 for quarters)
        const numberOfPeriods = game.format?.numberOfPeriods ?? 2;
        const finalPeriod = String(numberOfPeriods);

        // Calculate period-relative seconds for the final period
        // Frontend sends period-relative time directly
        let endPeriodSeconds: number;
        if (providedPeriodSecond !== undefined) {
          endPeriodSeconds = providedPeriodSecond;
        } else {
          // Fallback: compute from timer service (returns absolute), convert to period-relative
          const periodDurationSeconds =
            (game.format?.periodDurationMinutes ??
              Math.floor(totalDuration / numberOfPeriods)) * 60;
          const previousPeriodsSeconds =
            periodDurationSeconds * (numberOfPeriods - 1);
          const endAbsoluteSeconds =
            await this.gameTimingService.getGameDurationSeconds(
              gameId,
              totalDuration,
            );
          endPeriodSeconds = Math.max(
            0,
            endAbsoluteSeconds - previousPeriodsSeconds,
          );
        }

        // 1. Create PERIOD_END for final period - no GAME_END wrapper
        // PERIOD_END (final period) serves as the game end indicator
        // Skip publishing until children are created
        const periodEndEvent = await createEvent(
          'PERIOD_END',
          finalPeriod,
          endPeriodSeconds, // period-relative time
          true, // skipPublish
        );

        // 2. Create SUBSTITUTION_OUT for all on-field players as children of PERIOD_END
        for (const gameTeam of gameTeams) {
          await this.gameEventsService.createSubstitutionOutForAllOnField(
            gameTeam.id,
            finalPeriod,
            endPeriodSeconds,
            userId!,
            periodEndEvent.id,
          );
        }

        // 3. Publish PERIOD_END with childEvents (SUB_OUTs)
        const periodEndWithChildren = await this.gameEventRepository.findOne({
          where: { id: periodEndEvent.id },
          relations: [
            'eventType',
            'player',
            'recordedByUser',
            'gameTeam',
            'childEvents',
            'childEvents.eventType',
            'childEvents.player',
          ],
        });
        if (periodEndWithChildren) {
          await this.publishGameEvent(
            gameId,
            GameEventAction.CREATED,
            periodEndWithChildren,
          );
        }

        break;
      }
    }
  }

  /**
   * Creates stoppage events for pause/resume functionality.
   * pausedAt = Date means pause (create STOPPAGE_START)
   * pausedAt = null means resume (create STOPPAGE_END)
   *
   * @throws Error if required event type is not found in the database
   * @throws Error if userId is not provided
   */
  private async handlePauseResumeEvent(
    gameId: string,
    pausedAt: Date | null,
    userId?: string,
    gameTime: {
      period?: string;
      periodSecond?: number;
      occurredAt?: Date;
    } = {},
  ): Promise<void> {
    if (!userId) {
      throw new Error(
        `Cannot ${pausedAt ? 'pause' : 'resume'} game: userId is required`,
      );
    }

    const eventTypeName = pausedAt ? 'STOPPAGE_START' : 'STOPPAGE_END';

    const eventType = await this.eventTypeRepository.findOne({
      where: { name: eventTypeName },
    });

    if (!eventType) {
      const errorMsg =
        `Cannot ${pausedAt ? 'pause' : 'resume'} game: ` +
        `event type ${eventTypeName} not found. Database may not be properly seeded.`;
      this.logger.error(errorMsg);
      throw new Error(errorMsg);
    }

    // Get home team's gameTeamId for timing events (game-level events use home team)
    const homeGameTeam = await this.gameTeamRepository.findOne({
      where: { gameId, teamType: 'home' },
    });
    if (!homeGameTeam) {
      throw new Error(`Home team not found for game ${gameId}`);
    }

    const event = this.gameEventRepository.create({
      gameId,
      gameTeamId: homeGameTeam.id,
      eventTypeId: eventType.id,
      recordedByUserId: userId,
      // Clients that send the current period place the stoppage in game
      // time; older clients get the legacy period-less stoppage at 0.
      period: gameTime.period,
      periodSecond: gameTime.period ? (gameTime.periodSecond ?? 0) : 0,
      occurredAt: gameTime.occurredAt,
    });
    await this.gameEventRepository.save(event);
  }

  /**
   * Reopens a completed game by deleting the final PERIOD_END event and its children,
   * then setting the status back to the final period (e.g., SECOND_HALF).
   *
   * This allows adding missed events (goals, substitutions) to a game that was
   * accidentally completed too early.
   *
   * @param id - The ID of the game to reopen
   * @returns The updated game with status set to the final period
   * @throws NotFoundException if game not found
   * @throws Error if game is not in COMPLETED status
   */
  async reopenGame(id: string, userId: string): Promise<Game> {
    await this.assertCanTrackGame(id, userId);

    // Load game with format to determine final period
    const game = await this.gameRepository.findOne({
      where: { id },
      relations: ['format'],
    });

    if (!game) {
      throw new NotFoundException(`Game with ID ${id} not found`);
    }

    if (game.status !== GameStatus.COMPLETED) {
      throw new Error(
        `Cannot reopen game: game is in ${game.status} status, not COMPLETED`,
      );
    }

    // Determine final period from game format
    const numberOfPeriods = game.format?.numberOfPeriods ?? 2;
    const finalPeriod = String(numberOfPeriods);

    // Find the PERIOD_END event for the final period
    const periodEndEventType = await this.eventTypeRepository.findOne({
      where: { name: 'PERIOD_END' },
    });

    if (!periodEndEventType) {
      throw new Error('PERIOD_END event type not found in database');
    }

    const periodEndEvent = await this.gameEventRepository.findOne({
      where: {
        gameId: id,
        eventTypeId: periodEndEventType.id,
        period: finalPeriod,
      },
      relations: ['childEvents', 'childEvents.eventType', 'childEvents.player'],
    });

    if (periodEndEvent) {
      // The children (SUBSTITUTION_OUT) go with it. remove() clears the ids
      // on the entities it is given.
      const deletedIds = [
        periodEndEvent,
        ...(periodEndEvent.childEvents ?? []),
      ].map((e) => e.id);

      // Delete PERIOD_END - children (SUBSTITUTION_OUT) cascade automatically
      await this.gameEventRepository.remove(periodEndEvent);

      // Other devices drop only the events they are given ids for
      for (const deletedId of deletedIds) {
        await this.publishGameEvent(
          id,
          GameEventAction.DELETED,
          undefined,
          deletedId,
        );
      }

      this.logger.log(
        `Deleted PERIOD_END event ${deletedIds[0]} (period ${finalPeriod}) and ${deletedIds.length - 1} child events for game ${id}`,
      );
    }

    // Update game status back to the final period status and clear actualEnd
    // For 2 periods (halves): SECOND_HALF, for 4 periods: would be FOURTH_QUARTER, etc.
    // Currently only halves are supported, so we use SECOND_HALF
    await this.gameRepository
      .createQueryBuilder()
      .update(Game)
      .set({
        status: GameStatus.SECOND_HALF,
        actualEnd: () => 'NULL',
      })
      .where('id = :id', { id })
      .execute();

    this.logger.log(`Reopened game ${id} - status changed to SECOND_HALF`);

    return this.findOne(id);
  }

  /**
   * Publish a game event change to all subscribers.
   * Used for timing events (PERIOD_START, PERIOD_END, etc.) created by GamesService.
   */
  private async publishGameEvent(
    gameId: string,
    action: GameEventAction,
    event?: GameEvent,
    deletedEventId?: string,
  ): Promise<void> {
    const payload: GameEventSubscriptionPayload = {
      action,
      gameId,
      event: event ? createSlimGameEventForSubscription(event) : undefined,
      deletedEventId,
    };

    try {
      await this.pubSub.publish(`gameEvent:${gameId}`, {
        gameEventChanged: payload,
      });
    } catch (error) {
      // error, not warn: a failed publish means every subscriber for this
      // game is now out of sync, and PostgresPubSub's connect() never
      // resets a rejected connection promise - one failure can mean every
      // subsequent publish for the process's lifetime silently fails too.
      this.logger.error('Real-time game event notification failed', {
        action,
        error: error instanceof Error ? error.message : String(error),
        eventId: event?.id ?? deletedEventId,
        gameId,
      });
    }
  }
}
