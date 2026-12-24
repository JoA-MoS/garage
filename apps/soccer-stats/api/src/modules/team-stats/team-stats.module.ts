import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Team } from '../../entities/team.entity';
import { GameTeam } from '../../entities/game-team.entity';
import { GameEvent } from '../../entities/game-event.entity';
import { AuthModule } from '../auth/auth.module';
import { GameEventsModule } from '../game-events/game-events.module';
import { GamesModule } from '../games/games.module';
import { TeamMembersModule } from '../team-members/team-members.module';

import { TeamStatsResolver } from './team-stats.resolver';
import { TeamStatsService } from './team-stats.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Team, GameTeam, GameEvent]),
    AuthModule,
    GameEventsModule,
    GamesModule,
    TeamMembersModule,
  ],
  providers: [TeamStatsResolver, TeamStatsService],
  exports: [TeamStatsService],
})
export class TeamStatsModule {}
