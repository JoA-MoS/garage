import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { GameEvent } from '../../entities/game-event.entity';
import { GameTeam } from '../../entities/game-team.entity';
import { AuthenticatedUser } from '../auth/authenticated-user.type';
import { GamesService } from '../games/games.service';
import { TeamMembersService } from '../team-members/team-members.service';

interface GameReferences {
  gameTeamIds: Set<string>;
  eventIds: Set<string>;
  conflictIds: Set<string>;
}

/**
 * Lets a mutation through only if the user can track every game it touches, and
 * a query or subscription only if they are on a team in each. Use after
 * ClerkAuthGuard.
 *
 * It looks at every `gameTeamId`, `conflictId` and `...eventId` in the
 * arguments, at any depth, not just the main one: otherwise a coach could name
 * their own team along with an event from someone else's game. Event ids that
 * don't exist yet are skipped, because clients choose the ids of new events.
 */
@Injectable()
export class GameAccessGuard implements CanActivate {
  constructor(
    @InjectRepository(GameTeam)
    private readonly gameTeamsRepository: Repository<GameTeam>,
    @InjectRepository(GameEvent)
    private readonly gameEventsRepository: Repository<GameEvent>,
    @Inject(forwardRef(() => GamesService))
    private readonly gamesService: GamesService,
    private readonly teamMembersService: TeamMembersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const gql = GqlExecutionContext.create(context);
    const args = gql.getArgs();
    const isMutation = gql.getInfo().parentType.name === 'Mutation';

    const user: AuthenticatedUser | undefined = gql.getContext().req?.user;
    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    const refs: GameReferences = {
      gameTeamIds: new Set(),
      eventIds: new Set(),
      conflictIds: new Set(),
    };
    collectReferences(args, refs);
    const gameIds = new Set<string>();
    if (!isMutation) {
      // `gameEvent(id)`, and `gameId` as an argument or in an input
      if (args.id) refs.eventIds.add(args.id);
      const gameId = args.gameId ?? args.input?.gameId;
      if (gameId) gameIds.add(gameId);
    }

    const [gameTeams, events] = await Promise.all([
      this.gameTeamsRepository.find({
        where: { id: In([...refs.gameTeamIds]) },
        select: { id: true, gameId: true },
      }),
      this.gameEventsRepository.find({
        where: [
          { id: In([...refs.eventIds]) },
          { conflictId: In([...refs.conflictIds]) },
        ],
        select: { id: true, gameId: true },
      }),
    ]);

    [...gameTeams, ...events].forEach((r) => gameIds.add(r.gameId));
    if (gameIds.size === 0) {
      // Stats across games: the team's members only
      const teamId = args.input?.teamId;
      if (!isMutation && teamId) {
        if (!(await this.teamMembersService.isTeamMember(user.id, teamId))) {
          throw new ForbiddenException('You are not a member of this team');
        }
        return true;
      }
      // `playerCareerStats` counts only games of the user's own teams
      if (!isMutation && args.playerId) {
        return true;
      }
      throw new NotFoundException('Game or event not found');
    }
    for (const gameId of gameIds) {
      await (isMutation
        ? this.gamesService.assertCanTrackGame(gameId, user.id)
        : this.gamesService.assertCanViewGame(gameId, user.id));
    }
    return true;
  }
}

function collectReferences(value: unknown, refs: GameReferences): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectReferences(item, refs));
    return;
  }
  if (!value || typeof value !== 'object') {
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (typeof child !== 'string') {
      collectReferences(child, refs);
    } else if (key === 'gameTeamId') {
      refs.gameTeamIds.add(child);
    } else if (key === 'conflictId') {
      refs.conflictIds.add(child);
    } else if (/eventId$/i.test(key)) {
      refs.eventIds.add(child);
    }
  }
}
