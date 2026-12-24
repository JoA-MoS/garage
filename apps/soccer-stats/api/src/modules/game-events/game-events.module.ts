import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { GameEvent } from '../../entities/game-event.entity';
import { EventType } from '../../entities/event-type.entity';
import { GameTeam } from '../../entities/game-team.entity';
import { Game } from '../../entities/game.entity';
import { Team } from '../../entities/team.entity';
import { AppliedAction } from '../../entities/applied-action.entity';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { GamesModule } from '../games/games.module';
import { TeamMembersModule } from '../team-members/team-members.module';
import { DataLoadersModule } from '../dataloaders';

import { GameEventsService } from './game-events.service';
import { GameAccessGuard } from './game-access.guard';
import { GameEventsResolver } from './game-events.resolver';
import { GameEventFieldsResolver } from './game-event-fields.resolver';
import { LineupPlayerResolver } from './lineup-player.resolver';
import {
  EventCoreService,
  LineupService,
  GoalService,
  SubstitutionService,
  StatsService,
  PeriodService,
  EventManagementService,
  ActionReceiptService,
} from './services';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      GameEvent,
      EventType,
      GameTeam,
      Game,
      Team,
      AppliedAction,
    ]),
    forwardRef(() => AuthModule), // forwardRef needed due to DataLoadersModule dependency chain
    forwardRef(() => UsersModule), // forwardRef needed due to AuthModule re-exporting UsersModule
    forwardRef(() => GamesModule), // Circular dependency with GamesModule
    forwardRef(() => TeamMembersModule),
    forwardRef(() => DataLoadersModule), // DataLoadersModule imports this module for LineupService/StatsService
  ],
  providers: [
    // Core service (must be first - other services depend on it)
    EventCoreService,
    ActionReceiptService,
    // Specialized services
    LineupService,
    GoalService,
    SubstitutionService,
    StatsService,
    PeriodService,
    EventManagementService,
    // Facade service (public API)
    GameEventsService,
    GameAccessGuard,
    // GraphQL resolvers
    GameEventsResolver,
    GameEventFieldsResolver,
    LineupPlayerResolver,
  ],
  exports: [
    GameEventsService,
    StatsService,
    LineupService,
    ActionReceiptService,
  ],
})
export class GameEventsModule {}
