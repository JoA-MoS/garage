import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { User } from '../../entities/user.entity';
import { TeamMember } from '../../entities/team-member.entity';
import { AuthModule } from '../auth/auth.module';
import { TeamMembersModule } from '../team-members/team-members.module';

import { PlayersResolver } from './players.resolver';
import { PlayersService } from './players.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, TeamMember]),
    forwardRef(() => TeamMembersModule),
    forwardRef(() => AuthModule),
  ],
  providers: [PlayersResolver, PlayersService],
  exports: [PlayersService],
})
export class PlayersModule {}
