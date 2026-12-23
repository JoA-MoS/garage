import { UnauthorizedException } from '@nestjs/common';
import type { PubSub } from 'graphql-subscriptions';

import { Team } from '../../entities/team.entity';
import { AuthenticatedUser } from '../auth/authenticated-user.type';
import { TeamMembersService } from '../team-members/team-members.service';

import { TeamsResolver } from './teams.resolver';
import { TeamsService } from './teams.service';

describe('TeamsResolver.games', () => {
  const team = { id: 'team-1' } as Team;
  const getGameTeams = jest.fn().mockResolvedValue([{ id: 'game-team-1' }]);
  const resolver = new TeamsResolver(
    { getGameTeams } as unknown as TeamsService,
    {} as TeamMembersService,
    {} as PubSub,
  );

  beforeEach(() => getGameTeams.mockClear());

  it.each([
    ['a signed-out request', {}],
    ['a subscription, which has no request', null],
  ])('refuses %s', (_name, req) => {
    expect(() => resolver.games(team, req)).toThrow(UnauthorizedException);
    expect(getGameTeams).not.toHaveBeenCalled();
  });

  it('returns the games to a signed-in user', async () => {
    const user = { id: 'user-1' } as AuthenticatedUser;

    await expect(resolver.games(team, { user })).resolves.toEqual([
      { id: 'game-team-1' },
    ]);
  });
});
