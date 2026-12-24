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

interface GameReferences {
  gameTeamIds: Set<string>;
  eventIds: Set<string>;
  conflictIds: Set<string>;
}

/**
 * Lets a mutation through only if the user can manage every game it touches.
 * Queries and subscriptions pass. Use after ClerkAuthGuard.
 *
 * It looks at every `gameTeamId`, `conflictId` and `...eventId` in the
 * arguments, at any depth, not just the main one: otherwise a coach could name
 * their own team along with an event from someone else's game. Event ids that
 * don't exist yet are skipped, because clients choose the ids of new events.
 */
@Injectable()
export class GameManagerGuard implements CanActivate {
  constructor(
    @InjectRepository(GameTeam)
    private readonly gameTeamsRepository: Repository<GameTeam>,
    @InjectRepository(GameEvent)
    private readonly gameEventsRepository: Repository<GameEvent>,
    @Inject(forwardRef(() => GamesService))
    private readonly gamesService: GamesService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const gql = GqlExecutionContext.create(context);
    if (gql.getInfo().parentType.name !== 'Mutation') {
      return true;
    }

    const user: AuthenticatedUser | undefined = gql.getContext().req?.user;
    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    const refs: GameReferences = {
      gameTeamIds: new Set(),
      eventIds: new Set(),
      conflictIds: new Set(),
    };
    collectReferences(gql.getArgs(), refs);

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

    const gameIds = new Set([...gameTeams, ...events].map((r) => r.gameId));
    if (gameIds.size === 0) {
      throw new NotFoundException('Game or event not found');
    }
    for (const gameId of gameIds) {
      await this.gamesService.assertCanManageGame(gameId, user.id);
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
