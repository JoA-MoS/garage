import { ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { TeamMemberRole } from '../../entities/team-member-role.entity';
import { TeamMember } from '../../entities/team-member.entity';
import { User } from '../../entities/user.entity';
import { TeamMembersService } from '../team-members/team-members.service';

import { UsersService } from './users.service';

describe('UsersService permissions', () => {
  const findTeamIdsForUser = jest.fn();
  const findTeamIdsWithRole = jest.fn();
  const service = new UsersService(
    {} as Repository<User>,
    {} as Repository<TeamMember>,
    {} as Repository<TeamMemberRole>,
    {
      findTeamIdsForUser,
      findTeamIdsWithRole,
    } as unknown as TeamMembersService,
  );

  function setUp(person: Partial<User>, theirTeams: string[], mine: string[]) {
    jest.spyOn(service, 'findOne').mockResolvedValue(person as User);
    findTeamIdsForUser.mockResolvedValue(theirTeams);
    findTeamIdsWithRole.mockResolvedValue(mine);
  }

  describe('assertCanEdit', () => {
    it('allows your own profile, email included', async () => {
      await expect(
        service.assertCanEdit('me', { email: 'new@example.test' }, 'me'),
      ).resolves.toBeUndefined();
    });

    it('never allows setting a clerkId', async () => {
      await expect(
        service.assertCanEdit('me', { clerkId: 'other' }, 'me'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows a coach to edit someone on their team', async () => {
      setUp({ clerkId: 'c', email: 'a@example.test' }, ['t1', 't2'], ['t1']);

      await expect(
        service.assertCanEdit(
          'them',
          { firstName: 'New', email: 'a@example.test' },
          'me',
        ),
      ).resolves.toBeUndefined();
    });

    it('refuses people who are not on a team you run', async () => {
      setUp({}, ['t2'], ['t1']);

      await expect(
        service.assertCanEdit('them', { firstName: 'New' }, 'me'),
      ).rejects.toThrow(ForbiddenException);
    });

    it.each([
      ['refuses', 'has signed in', { clerkId: 'c' }, ['t1'], false],
      ['refuses', 'is also on another team', {}, ['t1', 't2'], false],
      ['allows', 'has never signed in', {}, ['t1'], true],
    ])(
      "%s changing someone's email when the person %s",
      async (_verb, _when, person, theirTeams, allowed) => {
        setUp(person, theirTeams, ['t1']);
        const result = service.assertCanEdit(
          'them',
          { email: 'new@example.test' },
          'me',
        );

        await (allowed
          ? expect(result).resolves.toBeUndefined()
          : expect(result).rejects.toThrow(ForbiddenException));
      },
    );
  });

  describe('assertCanRemove', () => {
    it.each([
      ['yourself', 'me', [], [], true],
      ['someone only on teams you manage', 'them', ['t1'], ['t1', 't3'], true],
      ['someone also on another team', 'them', ['t1', 't2'], ['t1'], false],
      ['someone on no team', 'them', [], ['t1'], false],
    ])('%s', async (_name, id, theirTeams, mine, allowed) => {
      setUp({}, theirTeams, mine);
      const result = service.assertCanRemove(id, 'me');

      await (allowed
        ? expect(result).resolves.toBeUndefined()
        : expect(result).rejects.toThrow(ForbiddenException));
    });
  });
});
