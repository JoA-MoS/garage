import 'reflect-metadata';
import {
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { In, Repository } from 'typeorm';

import { GameEvent } from '../../entities/game-event.entity';
import { GameTeam } from '../../entities/game-team.entity';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { GamesService } from '../games/games.service';
import { TeamMembersService } from '../team-members/team-members.service';

import { GameEventsResolver } from './game-events.resolver';
import { GameAccessGuard } from './game-access.guard';

describe('GameAccessGuard', () => {
  const findTeams = jest.fn();
  const findEvents = jest.fn();
  const assertCanTrackGame = jest.fn();
  const assertCanViewGame = jest.fn();
  const isTeamMember = jest.fn();
  const guard = new GameAccessGuard(
    { find: findTeams } as unknown as Repository<GameTeam>,
    { find: findEvents } as unknown as Repository<GameEvent>,
    { assertCanTrackGame, assertCanViewGame } as unknown as GamesService,
    { isTeamMember } as unknown as TeamMembersService,
  );

  const context = (args: object, type = 'Mutation') =>
    ({
      getType: () => 'graphql',
      getClass: () => GameEventsResolver,
      getHandler: () => undefined,
      getArgs: () => [
        undefined,
        args,
        { req: { user: { id: 'user-1' } } },
        { parentType: { name: type } },
      ],
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    jest.resetAllMocks();
    findTeams.mockResolvedValue([]);
    findEvents.mockResolvedValue([]);
    assertCanTrackGame.mockImplementation(async (gameId: string) => {
      if (gameId !== 'mine') throw new ForbiddenException();
    });
  });

  it('covers every game event mutation, after signing in is checked', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, GameEventsResolver)).toEqual([
      ClerkAuthGuard,
      GameAccessGuard,
    ]);
  });

  it('allows a mutation on a game the user can track', async () => {
    findTeams.mockResolvedValue([{ id: 'gt-1', gameId: 'mine' }]);

    await expect(
      guard.canActivate(context({ input: { gameTeamId: 'gt-1' } })),
    ).resolves.toBe(true);
    expect(assertCanTrackGame).toHaveBeenCalledWith('mine', 'user-1');
  });

  it("refuses the user's own team combined with another game's event", async () => {
    findTeams.mockResolvedValue([{ id: 'gt-1', gameId: 'mine' }]);
    findEvents.mockResolvedValue([{ id: 'event-1', gameId: 'theirs' }]);

    await expect(
      guard.canActivate(
        context({
          input: {
            gameTeamId: 'gt-1',
            substitutions: [{ playerOutEventId: 'event-1' }],
            swaps: [{ player1: { eventId: 'event-2' } }],
          },
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(findEvents.mock.calls[0][0].where[0]).toEqual({
      id: In(['event-1', 'event-2']),
    });
  });

  it('looks up events by conflict', async () => {
    findEvents.mockResolvedValue([{ id: 'event-1', gameId: 'theirs' }]);

    await expect(
      guard.canActivate(context({ conflictId: 'conflict-1' })),
    ).rejects.toThrow(ForbiddenException);
    expect(findEvents.mock.calls[0][0].where[1]).toEqual({
      conflictId: In(['conflict-1']),
    });
  });

  it('refuses a mutation that matches no game', async () => {
    await expect(
      guard.canActivate(context({ gameEventId: 'gone' })),
    ).rejects.toThrow(NotFoundException);
  });

  describe('reading', () => {
    beforeEach(() => {
      assertCanViewGame.mockImplementation(async (gameId: string) => {
        if (gameId !== 'mine') throw new ForbiddenException();
      });
    });

    it.each([
      ['Query', { gameTeamId: 'gt-1' }],
      ['Query', { id: 'event-1' }],
      ['Query', { gameEventId: 'event-1' }],
    ])('%s %j needs a team in the game', async (type, args) => {
      findTeams.mockResolvedValue([{ id: 'x', gameId: 'mine' }]);
      await expect(guard.canActivate(context(args, type))).resolves.toBe(true);

      findTeams.mockResolvedValue([{ id: 'x', gameId: 'theirs' }]);
      await expect(guard.canActivate(context(args, type))).rejects.toThrow(
        ForbiddenException,
      );
      expect(assertCanTrackGame).not.toHaveBeenCalled();
    });

    it.each([
      ['Subscription', { gameId: 'theirs' }],
      ['Query', { input: { teamId: 'team-1', gameId: 'theirs' } }],
    ])("%s %j is refused for someone else's game", async (type, args) => {
      isTeamMember.mockResolvedValue(true);
      await expect(guard.canActivate(context(args, type))).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('needs membership for stats across games', async () => {
      const stats = context({ input: { teamId: 'team-1' } }, 'Query');
      isTeamMember.mockResolvedValue(true);
      await expect(guard.canActivate(stats)).resolves.toBe(true);

      isTeamMember.mockResolvedValue(false);
      await expect(guard.canActivate(stats)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('refuses a query it does not recognise', async () => {
      await expect(guard.canActivate(context({}, 'Query'))).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
