import { Injectable, NotFoundException } from '@nestjs/common';

import { GameEvent } from '../../../entities/game-event.entity';
import { Game } from '../../../entities/game.entity';
import { GameTimingService } from '../../games/game-timing.service';
import {
  PlayerPositionStats,
  PositionTime,
} from '../dto/player-position-stats.output';
import { PlayerFullStats } from '../dto/player-full-stats.output';
import { PlayerStatsInput } from '../dto/player-stats.input';
import {
  PlayerCareerStats,
  PlayerGameEntry,
  PlayerTeamStats,
} from '../dto/player-career-stats.output';

import { EventCoreService } from './event-core.service';

/**
 * Service responsible for player statistics calculations.
 * Handles position-time tracking and comprehensive player stats.
 */
@Injectable()
export class StatsService {
  constructor(
    private readonly coreService: EventCoreService,
    private readonly gameTimingService: GameTimingService,
  ) {}

  private get gameEventsRepository() {
    return this.coreService.gameEventsRepository;
  }

  private get gameTeamsRepository() {
    return this.coreService.gameTeamsRepository;
  }

  private get gamesRepository() {
    return this.coreService.gamesRepository;
  }

  private get teamsRepository() {
    return this.coreService.teamsRepository;
  }

  async getPlayerPositionStats(
    gameTeamId: string,
  ): Promise<PlayerPositionStats[]> {
    const gameTeam = await this.gameTeamsRepository.findOne({
      where: { id: gameTeamId },
      relations: ['game'],
    });

    if (!gameTeam) {
      throw new NotFoundException(`GameTeam ${gameTeamId} not found`);
    }

    const game = await this.gamesRepository.findOne({
      where: { id: gameTeam.gameId },
    });

    if (!game) {
      throw new NotFoundException(`Game not found for GameTeam ${gameTeamId}`);
    }

    // Get all events for this game team
    const events = await this.gameEventsRepository.find({
      where: { gameTeamId },
      relations: ['eventType', 'player'],
    });

    // Sort events by period first, then by periodSecond within each period
    // This ensures period 1 events come before period 2 events
    // Events without a period (like GAME_ROSTER) are treated as period 0
    events.sort((a, b) => {
      const periodA = a.period ?? '0';
      const periodB = b.period ?? '0';
      if (periodA !== periodB) {
        return periodA.localeCompare(periodB);
      }
      if (a.periodSecond !== b.periodSecond) {
        return a.periodSecond - b.periodSecond;
      }
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

    // Get period-aware timing info
    const periodTiming = await this.gameTimingService.getPeriodTimingInfo(
      game.id,
      game.format?.durationMinutes,
    );

    // Track player position time spans with period awareness
    type PlayerTimeSpan = {
      playerId?: string;
      playerName?: string;
      externalPlayerName?: string;
      externalPlayerNumber?: string;
      spans: Array<{
        position: string;
        period: string;
        startSeconds: number;
        endSeconds?: number;
      }>;
    };

    const playerTimeMap: Map<string, PlayerTimeSpan> = new Map();

    // Process events to build time spans
    for (const event of events) {
      const playerKey = event.playerId || event.externalPlayerName || event.id;
      const playerName = event.player
        ? `${event.player.firstName || ''} ${
            event.player.lastName || ''
          }`.trim() || event.player.email
        : undefined;

      // Use periodSecond for time within each period
      const eventSeconds = event.periodSecond;
      const eventPeriod = event.period ?? '1';

      let playerData = playerTimeMap.get(playerKey);
      if (!playerData) {
        playerData = {
          playerId: event.playerId,
          playerName,
          externalPlayerName: event.externalPlayerName,
          externalPlayerNumber: event.externalPlayerNumber,
          spans: [],
        };
        playerTimeMap.set(playerKey, playerData);
      }

      switch (event.eventType.name) {
        case 'SUBSTITUTION_IN':
          // Player enters at this position
          if (event.position) {
            playerData.spans.push({
              position: event.position,
              period: eventPeriod,
              startSeconds: eventSeconds,
            });
          }
          break;

        case 'SUBSTITUTION_OUT': {
          // Close any open span for this player
          const openSpan = playerData.spans.find(
            (s) => s.endSeconds === undefined,
          );
          if (openSpan) {
            openSpan.endSeconds = eventSeconds;
          }
          break;
        }

        case 'POSITION_SWAP':
        case 'POSITION_CHANGE': {
          // Close current span and start new one with new position
          const currentSpan = playerData.spans.find(
            (s) => s.endSeconds === undefined,
          );
          if (currentSpan) {
            currentSpan.endSeconds = eventSeconds;
          }
          if (event.position) {
            playerData.spans.push({
              position: event.position,
              period: eventPeriod,
              startSeconds: eventSeconds,
            });
          }
          break;
        }
      }
    }

    // Helper to get period duration for open span calculation
    const getPeriodEndSeconds = (period: string): number => {
      if (period === '1') {
        // For period 1, use period1 duration (either completed or current)
        return periodTiming.currentPeriod === '1'
          ? periodTiming.currentPeriodSeconds
          : periodTiming.period1DurationSeconds;
      } else if (period === '2') {
        // For period 2, use period2 duration (either completed or current)
        return periodTiming.currentPeriod === '2'
          ? periodTiming.currentPeriodSeconds
          : periodTiming.period2DurationSeconds;
      }
      // For other periods (OT), use current period seconds if we're in that period
      return periodTiming.currentPeriod === period
        ? periodTiming.currentPeriodSeconds
        : 0;
    };

    // Calculate stats for each player
    const stats: PlayerPositionStats[] = [];

    for (const [, playerData] of playerTimeMap) {
      const positionTimeMap: Map<string, number> = new Map();
      let totalSeconds = 0;

      for (const span of playerData.spans) {
        // Use period-specific end time for open spans
        const endSeconds = span.endSeconds ?? getPeriodEndSeconds(span.period);
        const duration = Math.max(0, endSeconds - span.startSeconds);

        totalSeconds += duration;

        const currentPositionTime = positionTimeMap.get(span.position) || 0;
        positionTimeMap.set(span.position, currentPositionTime + duration);
      }

      // Only include players who have played
      if (totalSeconds > 0) {
        const positionTimes: PositionTime[] = [];
        for (const [position, seconds] of positionTimeMap) {
          positionTimes.push({
            position,
            minutes: Math.floor(seconds / 60),
            seconds: seconds % 60,
          });
        }

        // Sort by time played (descending)
        positionTimes.sort(
          (a, b) => b.minutes * 60 + b.seconds - (a.minutes * 60 + a.seconds),
        );

        stats.push({
          playerId: playerData.playerId,
          playerName: playerData.playerName,
          externalPlayerName: playerData.externalPlayerName,
          externalPlayerNumber: playerData.externalPlayerNumber,
          totalMinutes: Math.floor(totalSeconds / 60),
          totalSeconds: totalSeconds % 60,
          totalPlayTimeSeconds: totalSeconds,
          positionTimes,
        });
      }
    }

    // Sort by total time played (descending)
    stats.sort(
      (a, b) =>
        b.totalMinutes * 60 +
        b.totalSeconds -
        (a.totalMinutes * 60 + a.totalSeconds),
    );

    return stats;
  }

  /**
   * Get comprehensive player statistics with flexible filtering
   * @param input - Filter options: teamId (required), gameId (optional), startDate/endDate (optional)
   * @returns Array of player stats with playing time, goals, assists, and games played
   */
  async getPlayerStats(input: PlayerStatsInput): Promise<PlayerFullStats[]> {
    // Verify team exists
    const team = await this.teamsRepository.findOne({
      where: { id: input.teamId },
    });
    if (!team) {
      throw new NotFoundException(`Team ${input.teamId} not found`);
    }

    // Build query for game teams
    const gameTeamsQuery = this.gameTeamsRepository
      .createQueryBuilder('gt')
      .innerJoinAndSelect('gt.game', 'g')
      .where('gt.teamId = :teamId', { teamId: input.teamId });

    // Apply filters
    if (input.gameId) {
      gameTeamsQuery.andWhere('g.id = :gameId', { gameId: input.gameId });
    } else {
      // Aggregate stats only count completed games
      gameTeamsQuery.andWhere("g.status = 'COMPLETED'");
      if (input.startDate && input.endDate) {
        gameTeamsQuery.andWhere(
          'g.scheduledStart BETWEEN :startDate AND :endDate',
          {
            startDate: input.startDate,
            endDate: input.endDate,
          },
        );
      }
    }

    const gameTeams = await gameTeamsQuery.getMany();

    if (gameTeams.length === 0) {
      return [];
    }

    const gameTeamIds = gameTeams.map((gt) => gt.id);
    const gameMap = new Map<string, Game>();
    gameTeams.forEach((gt) => gameMap.set(gt.id, gt.game));

    // Get all events for these game teams
    const events = await this.gameEventsRepository
      .createQueryBuilder('ge')
      .innerJoinAndSelect('ge.eventType', 'et')
      .leftJoinAndSelect('ge.player', 'p')
      .where('ge.gameTeamId IN (:...gameTeamIds)', { gameTeamIds })
      .orderBy('ge.gameTeamId', 'ASC')
      .addOrderBy('ge.period', 'ASC')
      .addOrderBy('ge.periodSecond', 'ASC')
      .addOrderBy('ge.createdAt', 'ASC')
      .getMany();

    // Track aggregated stats per player
    type PlayerAggregatedStats = {
      playerId?: string;
      playerName?: string;
      externalPlayerName?: string;
      externalPlayerNumber?: string;
      totalSeconds: number;
      positionSecondsMap: Map<string, number>;
      goals: number;
      unassistedGoals: number;
      assists: number;
      gamesPlayed: Set<string>; // Set of gameTeamIds they participated in
      // For live time tracking (only relevant when filtering by single gameId)
      isOnField?: boolean;
      lastEntryGameSeconds?: number;
      currentPosition?: string;
    };

    const playerStatsMap: Map<string, PlayerAggregatedStats> = new Map();

    // Helper to get or create player stats entry
    const getPlayerStats = (event: GameEvent): PlayerAggregatedStats => {
      const playerKey = event.playerId || event.externalPlayerName || event.id;
      let stats = playerStatsMap.get(playerKey);
      if (!stats) {
        const playerName = event.player
          ? `${event.player.firstName || ''} ${
              event.player.lastName || ''
            }`.trim() || event.player.email
          : undefined;
        stats = {
          playerId: event.playerId,
          playerName,
          externalPlayerName: event.externalPlayerName,
          externalPlayerNumber: event.externalPlayerNumber,
          totalSeconds: 0,
          positionSecondsMap: new Map(),
          goals: 0,
          unassistedGoals: 0,
          assists: 0,
          gamesPlayed: new Set(),
        };
        playerStatsMap.set(playerKey, stats);
      }
      return stats;
    };

    // Build set of goal event IDs that have an associated assist (for unassisted goals tracking)
    const assistedGoalIds = new Set<string>();
    for (const event of events) {
      if (event.eventType.name === 'ASSIST' && event.parentEventId) {
        assistedGoalIds.add(event.parentEventId);
      }
    }

    // Group events by gameTeamId for processing
    const eventsByGameTeam = new Map<string, GameEvent[]>();
    for (const event of events) {
      const gameTeamEvents = eventsByGameTeam.get(event.gameTeamId) || [];
      gameTeamEvents.push(event);
      eventsByGameTeam.set(event.gameTeamId, gameTeamEvents);
    }

    // Sort events within each game team by period, then by periodSecond
    // This ensures period 1 events come before period 2 events
    for (const [, gameTeamEvents] of eventsByGameTeam) {
      gameTeamEvents.sort((a, b) => {
        const periodA = a.period ?? '0';
        const periodB = b.period ?? '0';
        if (periodA !== periodB) {
          return periodA.localeCompare(periodB);
        }
        if (a.periodSecond !== b.periodSecond) {
          return a.periodSecond - b.periodSecond;
        }
        return a.createdAt.getTime() - b.createdAt.getTime();
      });
    }

    // Process events for each game team
    for (const [gameTeamId, gameTeamEvents] of eventsByGameTeam) {
      const game = gameMap.get(gameTeamId);
      if (!game) continue;

      // Get period-aware timing info for this game
      const periodTiming = await this.gameTimingService.getPeriodTimingInfo(
        game.id,
        game.format?.durationMinutes,
      );

      // Helper to get period duration for open span calculation
      const getPeriodEndSeconds = (period: string): number => {
        if (period === '1') {
          return periodTiming.currentPeriod === '1'
            ? periodTiming.currentPeriodSeconds
            : periodTiming.period1DurationSeconds;
        } else if (period === '2') {
          return periodTiming.currentPeriod === '2'
            ? periodTiming.currentPeriodSeconds
            : periodTiming.period2DurationSeconds;
        }
        return periodTiming.currentPeriod === period
          ? periodTiming.currentPeriodSeconds
          : 0;
      };

      // Track open spans for this game with period awareness
      type PlayerSpan = {
        position: string;
        period: string;
        startSeconds: number;
      };
      const playerOpenSpans: Map<string, PlayerSpan | null> = new Map();

      for (const event of gameTeamEvents) {
        const playerKey =
          event.playerId || event.externalPlayerName || event.id;
        const playerStats = getPlayerStats(event);
        // Use periodSecond for time within each period
        const eventSeconds = event.periodSecond;
        const eventPeriod = event.period ?? '1';

        switch (event.eventType.name) {
          case 'SUBSTITUTION_IN':
            if (event.position) {
              playerOpenSpans.set(playerKey, {
                position: event.position,
                period: eventPeriod,
                startSeconds: eventSeconds,
              });
              playerStats.gamesPlayed.add(gameTeamId);
            }
            break;

          case 'SUBSTITUTION_OUT': {
            const openSpan = playerOpenSpans.get(playerKey);
            if (openSpan) {
              const duration = Math.max(
                0,
                eventSeconds - openSpan.startSeconds,
              );
              playerStats.totalSeconds += duration;
              const currentPositionTime =
                playerStats.positionSecondsMap.get(openSpan.position) || 0;
              playerStats.positionSecondsMap.set(
                openSpan.position,
                currentPositionTime + duration,
              );
              playerOpenSpans.set(playerKey, null);
            }
            break;
          }

          case 'POSITION_SWAP':
          case 'POSITION_CHANGE': {
            const openSpan = playerOpenSpans.get(playerKey);
            if (openSpan) {
              // Close current span
              const duration = Math.max(
                0,
                eventSeconds - openSpan.startSeconds,
              );
              playerStats.totalSeconds += duration;
              const currentPositionTime =
                playerStats.positionSecondsMap.get(openSpan.position) || 0;
              playerStats.positionSecondsMap.set(
                openSpan.position,
                currentPositionTime + duration,
              );
            }
            // Start new span with new position
            if (event.position) {
              playerOpenSpans.set(playerKey, {
                position: event.position,
                period: eventPeriod,
                startSeconds: eventSeconds,
              });
            }
            break;
          }

          case 'GOAL':
            playerStats.goals += 1;
            if (!assistedGoalIds.has(event.id)) {
              playerStats.unassistedGoals += 1;
            }
            playerStats.gamesPlayed.add(gameTeamId);
            break;

          case 'ASSIST':
            playerStats.assists += 1;
            playerStats.gamesPlayed.add(gameTeamId);
            break;

          case 'GAME_ROSTER':
            // Player on roster - mark as participating in game (may or may not play)
            playerStats.gamesPlayed.add(gameTeamId);
            break;
        }
      }

      // For players with open spans (still on field), DON'T add live time here.
      // Only record their lastEntryPeriodSecond so the UI can calculate live time.
      // This ensures the stats service doesn't disagree with the lineup service
      // about who is "on field" - the lineup service is the single source of truth.
      //
      // The value is PERIOD-RELATIVE (seconds into the current period when they entered).
      // Period transitions create SUB_OUT at period end and SUB_IN at period start,
      // so a player who played both periods will have lastEntryPeriodSecond=0 for period 2.
      for (const [playerKey, openSpan] of playerOpenSpans) {
        if (openSpan) {
          const playerStats = playerStatsMap.get(playerKey);
          if (playerStats && input.gameId) {
            // Record when they entered (period-relative seconds) and their current position
            // UI calculates: bankedTime + (currentPeriodSecond - lastEntryPeriodSecond) + ticks
            playerStats.lastEntryGameSeconds = openSpan.startSeconds;
            playerStats.currentPosition = openSpan.position;
          }
        }
      }
    }

    // Convert to PlayerFullStats array
    const results: PlayerFullStats[] = [];

    for (const [, playerStats] of playerStatsMap) {
      // Skip players who never participated (shouldn't happen, but just in case)
      if (playerStats.gamesPlayed.size === 0) continue;

      const positionTimes: PositionTime[] = [];
      for (const [position, seconds] of playerStats.positionSecondsMap) {
        positionTimes.push({
          position,
          minutes: Math.floor(seconds / 60),
          seconds: seconds % 60,
        });
      }

      // Sort by time played (descending)
      positionTimes.sort(
        (a, b) => b.minutes * 60 + b.seconds - (a.minutes * 60 + a.seconds),
      );

      results.push({
        playerId: playerStats.playerId,
        playerName: playerStats.playerName,
        externalPlayerName: playerStats.externalPlayerName,
        externalPlayerNumber: playerStats.externalPlayerNumber,
        totalMinutes: Math.floor(playerStats.totalSeconds / 60),
        totalSeconds: playerStats.totalSeconds % 60,
        totalPlayTimeSeconds: playerStats.totalSeconds,
        positionTimes,
        goals: playerStats.goals,
        unassistedGoals: playerStats.unassistedGoals,
        assists: playerStats.assists,
        gamesPlayed: playerStats.gamesPlayed.size,
        isOnField: playerStats.isOnField ?? false, // Explicitly false if not set
        lastEntryGameSeconds: playerStats.lastEntryGameSeconds,
        currentPosition: playerStats.currentPosition,
      });
    }

    // Sort by total time played (descending)
    results.sort(
      (a, b) =>
        b.totalMinutes * 60 +
        b.totalSeconds -
        (a.totalMinutes * 60 + a.totalSeconds),
    );

    return results;
  }

  /**
   * Get player stats by gameTeamId.
   * Convenience method that looks up teamId/gameId from the GameTeam.
   */
  async getPlayerStatsByGameTeamId(
    gameTeamId: string,
  ): Promise<PlayerFullStats[]> {
    const gameTeam = await this.gameTeamsRepository.findOne({
      where: { id: gameTeamId },
    });

    if (!gameTeam) {
      throw new NotFoundException(`GameTeam ${gameTeamId} not found`);
    }

    return this.getPlayerStats({
      teamId: gameTeam.teamId,
      gameId: gameTeam.gameId,
    });
  }

  /**
   * Get career stats for a single registered player across all completed games.
   * Returns aggregate totals, per-team breakdown, and full game history.
   * Someone else's stats count only games for teams the viewer is on.
   */
  async getPlayerCareerStats(
    playerId: string,
    viewerId: string,
  ): Promise<PlayerCareerStats> {
    // Find distinct game team IDs where this player has events in completed games.
    // Using a two-step approach (get IDs first, then load with relations) to avoid
    // DISTINCT ON + ORDER BY issues with TypeORM.
    const rawRows = await this.gameTeamsRepository
      .createQueryBuilder('gt')
      .select('gt.id', 'id')
      .innerJoin('gt.game', 'g')
      .innerJoin(
        'game_events',
        'ge',
        'ge."gameTeamId" = gt.id AND ge."playerId" = :playerId',
        { playerId },
      )
      .where("g.status = 'COMPLETED'")
      .andWhere(
        `(:playerId = :viewerId OR EXISTS (
          SELECT 1 FROM team_members tm
          WHERE tm."teamId" = gt."teamId"
            AND tm."userId" = :viewerId
            AND tm."isActive"
        ))`,
        { viewerId },
      )
      .getRawMany<{ id: string }>();

    const uniqueGameTeamIds = [...new Set(rawRows.map((r) => r.id))];

    if (uniqueGameTeamIds.length === 0) {
      return {
        playerId,
        playerName: 'Unknown',
        totalGamesPlayed: 0,
        totalGoals: 0,
        totalAssists: 0,
        totalUnassistedGoals: 0,
        totalPlayTimeSeconds: 0,
        teamStats: [],
        gameHistory: [],
      };
    }

    const participatingGameTeams = await this.gameTeamsRepository
      .createQueryBuilder('gt')
      .innerJoinAndSelect('gt.game', 'g')
      .innerJoinAndSelect('gt.team', 't')
      .where('gt.id IN (:...uniqueGameTeamIds)', { uniqueGameTeamIds })
      .getMany();

    // Load all events for these game teams (needed for span calc + assisted goals)
    const allEvents = await this.gameEventsRepository
      .createQueryBuilder('ge')
      .innerJoinAndSelect('ge.eventType', 'et')
      .leftJoinAndSelect('ge.player', 'p')
      .where('ge.gameTeamId IN (:...uniqueGameTeamIds)', { uniqueGameTeamIds })
      .orderBy('ge.gameTeamId', 'ASC')
      .addOrderBy('ge.period', 'ASC')
      .addOrderBy('ge.periodSecond', 'ASC')
      .addOrderBy('ge.createdAt', 'ASC')
      .getMany();

    // Build set of goal IDs that were assisted (used for unassistedGoals calculation)
    const assistedGoalIds = new Set<string>();
    for (const event of allEvents) {
      if (event.eventType.name === 'ASSIST' && event.parentEventId) {
        assistedGoalIds.add(event.parentEventId);
      }
    }

    // Group events by gameTeamId
    const eventsByGameTeam = new Map<string, GameEvent[]>();
    for (const event of allEvents) {
      const list = eventsByGameTeam.get(event.gameTeamId) ?? [];
      list.push(event);
      eventsByGameTeam.set(event.gameTeamId, list);
    }

    // Build lookup maps for game teams and games
    const gameTeamById = new Map(
      participatingGameTeams.map((gt) => [gt.id, gt]),
    );
    const gameIds = [...new Set(participatingGameTeams.map((gt) => gt.gameId))];

    // Load all game teams for these games to get opponent info
    const allGameTeamsForGames = await this.gameTeamsRepository
      .createQueryBuilder('gt')
      .innerJoinAndSelect('gt.team', 't')
      .where('gt.gameId IN (:...gameIds)', { gameIds })
      .getMany();

    const gameTeamsByGameId = new Map<string, typeof allGameTeamsForGames>();
    for (const gt of allGameTeamsForGames) {
      const list = gameTeamsByGameId.get(gt.gameId) ?? [];
      list.push(gt);
      gameTeamsByGameId.set(gt.gameId, list);
    }

    // Compute scores from GOAL events per game team (source of truth)
    const allGameTeamIds = allGameTeamsForGames.map((gt) => gt.id);
    const scoreByGameTeamId = new Map<string, number>();
    if (allGameTeamIds.length > 0) {
      const goalRows = await this.gameTeamsRepository.manager
        .createQueryBuilder()
        .select('ge."gameTeamId"', 'gameTeamId')
        .addSelect('COUNT(*)', 'goals')
        .from('game_events', 'ge')
        .innerJoin('event_types', 'et', 'et.id = ge."eventTypeId"')
        .where('ge."gameTeamId" IN (:...gameTeamIds)', {
          gameTeamIds: allGameTeamIds,
        })
        .andWhere("et.name = 'GOAL'")
        .groupBy('ge."gameTeamId"')
        .getRawMany<{ gameTeamId: string; goals: string }>();
      for (const row of goalRows) {
        scoreByGameTeamId.set(row.gameTeamId, parseInt(row.goals, 10));
      }
    }

    // Extract player name from first event that has the player relation loaded
    const playerEvent = allEvents.find(
      (e) => e.playerId === playerId && e.player,
    );
    const playerName: string = playerEvent?.player
      ? ((`${playerEvent.player.firstName || ''} ${playerEvent.player.lastName || ''}`.trim() ||
          playerEvent.player.email) ??
        'Unknown')
      : 'Unknown';

    // Process each game team to build per-game stats for this player
    const gameHistory: PlayerGameEntry[] = [];
    const teamAggMap = new Map<
      string,
      {
        teamId: string;
        teamName: string;
        gamesPlayed: number;
        goals: number;
        assists: number;
        unassistedGoals: number;
        totalPlayTimeSeconds: number;
      }
    >();

    for (const [gameTeamId, gameTeamEvents] of eventsByGameTeam) {
      const gt = gameTeamById.get(gameTeamId);
      if (!gt) continue;

      const game = gt.game as Game;
      const team = gt.team;

      const periodTiming = await this.gameTimingService.getPeriodTimingInfo(
        game.id,
        game.format?.durationMinutes,
      );

      const getPeriodEndSeconds = (period: string): number => {
        if (period === '1') {
          return periodTiming.currentPeriod === '1'
            ? periodTiming.currentPeriodSeconds
            : periodTiming.period1DurationSeconds;
        } else if (period === '2') {
          return periodTiming.currentPeriod === '2'
            ? periodTiming.currentPeriodSeconds
            : periodTiming.period2DurationSeconds;
        }
        return periodTiming.currentPeriod === period
          ? periodTiming.currentPeriodSeconds
          : 0;
      };

      let totalPlayTimeSeconds = 0;
      let goals = 0;
      let unassistedGoals = 0;
      let assists = 0;
      let participated = false;

      type OpenSpan = {
        position: string;
        period: string;
        startSeconds: number;
      };
      let openSpan: OpenSpan | null = null;

      for (const event of gameTeamEvents) {
        if (event.playerId !== playerId) continue;

        participated = true;
        const eventSeconds = event.periodSecond;
        const eventPeriod = event.period ?? '1';

        switch (event.eventType.name) {
          case 'SUBSTITUTION_IN':
            if (event.position) {
              openSpan = {
                position: event.position,
                period: eventPeriod,
                startSeconds: eventSeconds,
              };
            }
            break;

          case 'SUBSTITUTION_OUT':
            if (openSpan) {
              totalPlayTimeSeconds += Math.max(
                0,
                eventSeconds - openSpan.startSeconds,
              );
              openSpan = null;
            }
            break;

          case 'POSITION_SWAP':
          case 'POSITION_CHANGE':
            if (openSpan) {
              totalPlayTimeSeconds += Math.max(
                0,
                eventSeconds - openSpan.startSeconds,
              );
            }
            if (event.position) {
              openSpan = {
                position: event.position,
                period: eventPeriod,
                startSeconds: eventSeconds,
              };
            }
            break;

          case 'GOAL':
            goals++;
            if (!assistedGoalIds.has(event.id)) {
              unassistedGoals++;
            }
            break;

          case 'ASSIST':
            assists++;
            break;

          case 'GAME_ROSTER':
            participated = true;
            break;
        }
      }

      // Close any open span at period end (defensive — COMPLETED games should have SUB_OUTs)
      if (openSpan) {
        totalPlayTimeSeconds += Math.max(
          0,
          getPeriodEndSeconds(openSpan.period) - openSpan.startSeconds,
        );
      }

      if (!participated) continue;

      // Determine opponent, score, and result
      const allTeamsInGame = gameTeamsByGameId.get(game.id) ?? [];
      const opponentGt = allTeamsInGame.find((ogt) => ogt.id !== gameTeamId);
      const opponentName = opponentGt?.team?.name;
      const teamScore = scoreByGameTeamId.get(gameTeamId) ?? 0;
      const opponentScore = opponentGt
        ? (scoreByGameTeamId.get(opponentGt.id) ?? 0)
        : undefined;

      let result = 'N/A';
      if (opponentScore !== undefined) {
        if (teamScore > opponentScore) result = 'W';
        else if (teamScore < opponentScore) result = 'L';
        else result = 'D';
      }

      gameHistory.push({
        gameId: game.id,
        gameTeamId,
        gameDate: game.scheduledStart?.toISOString(),
        teamId: team.id,
        teamName: team.name,
        opponentName,
        teamScore,
        opponentScore,
        result,
        goals,
        assists,
        unassistedGoals,
        totalPlayTimeSeconds,
      });

      // Accumulate team-level stats
      const existing = teamAggMap.get(team.id) ?? {
        teamId: team.id,
        teamName: team.name,
        gamesPlayed: 0,
        goals: 0,
        assists: 0,
        unassistedGoals: 0,
        totalPlayTimeSeconds: 0,
      };
      existing.gamesPlayed++;
      existing.goals += goals;
      existing.assists += assists;
      existing.unassistedGoals += unassistedGoals;
      existing.totalPlayTimeSeconds += totalPlayTimeSeconds;
      teamAggMap.set(team.id, existing);
    }

    // Sort game history newest first. Dates are ISO strings, which sort
    // chronologically; undated games go last.
    gameHistory.sort((a, b) =>
      (b.gameDate ?? '').localeCompare(a.gameDate ?? ''),
    );

    const teamStats: PlayerTeamStats[] = [...teamAggMap.values()].sort(
      (a, b) => b.gamesPlayed - a.gamesPlayed,
    );

    return {
      playerId,
      playerName,
      totalGamesPlayed: gameHistory.length,
      totalGoals: gameHistory.reduce((sum, g) => sum + g.goals, 0),
      totalAssists: gameHistory.reduce((sum, g) => sum + g.assists, 0),
      totalUnassistedGoals: gameHistory.reduce(
        (sum, g) => sum + g.unassistedGoals,
        0,
      ),
      totalPlayTimeSeconds: gameHistory.reduce(
        (sum, g) => sum + g.totalPlayTimeSeconds,
        0,
      ),
      teamStats,
      gameHistory,
    };
  }
}
