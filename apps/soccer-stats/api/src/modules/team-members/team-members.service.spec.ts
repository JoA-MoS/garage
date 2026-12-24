import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { TeamMemberRole } from '../../entities/team-member-role.entity';
import { TeamMember, TeamRole } from '../../entities/team-member.entity';
import { Team } from '../../entities/team.entity';
import { User } from '../../entities/user.entity';

import { TeamMembersService } from './team-members.service';

describe('TeamMembersService permissions', () => {
  const findOne = jest.fn();
  const find = jest.fn();
  const service = new TeamMembersService(
    { findOne, find } as unknown as Repository<TeamMember>,
    {} as Repository<TeamMemberRole>,
    {} as Repository<Team>,
    {} as Repository<User>,
  );
  const member = (role: TeamRole, isActive = true) => ({
    teamId: 'team-1',
    isActive,
    roles: [{ role }],
  });

  beforeEach(() => findOne.mockReset());

  it.each([
    [TeamRole.OWNER, TeamRole.MANAGER],
    [TeamRole.OWNER, TeamRole.COACH],
    [TeamRole.MANAGER, TeamRole.COACH],
    [TeamRole.MANAGER, undefined],
  ])('lets a %s grant %s', async (role, granting) => {
    findOne.mockResolvedValue(member(role));

    await expect(
      service.assertCanManageMembers('user-1', 'team-1', granting),
    ).resolves.toBeUndefined();
  });

  it.each([
    [TeamRole.MANAGER, TeamRole.OWNER],
    [TeamRole.MANAGER, TeamRole.MANAGER],
    [TeamRole.COACH, TeamRole.FAN],
    [TeamRole.PLAYER, TeamRole.COACH],
  ])('does not let a %s grant %s', async (role, granting) => {
    findOne.mockResolvedValue(member(role));

    await expect(
      service.assertCanManageMembers('user-1', 'team-1', granting),
    ).rejects.toThrow(ForbiddenException);
  });

  it.each([
    ['someone on no team', [], true],
    ['a teammate', ['team-1', 'team-2'], true],
    ["another team's player", ['team-2'], false],
  ])('adding %s', async (_who, theirTeams, allowed) => {
    find.mockImplementation(async ({ where }) =>
      (where.userId === 'coach' ? ['team-1'] : theirTeams).map((teamId) => ({
        teamId,
      })),
    );

    const added = service.assertCanAddPerson('coach', 'person');
    await (allowed
      ? expect(added).resolves.toBeUndefined()
      : expect(added).rejects.toThrow(ForbiddenException));
  });

  it.each([
    ['a manager', 'another manager', TeamRole.MANAGER, false],
    ['a manager', 'another manager', undefined, false],
    ['a manager', 'another manager', TeamRole.COACH, true],
    ['a manager', 'themselves', TeamRole.MANAGER, true],
    ['the owner', 'a manager', undefined, true],
  ])(
    '%s taking from %s: %s (allowed: %s)',
    async (actor, target, role, allowed) => {
      findOne.mockImplementation(async ({ where }) =>
        where.id
          ? {
              ...member(TeamRole.MANAGER),
              userId: target === 'themselves' ? 'user-1' : 'user-2',
            }
          : member(actor === 'the owner' ? TeamRole.OWNER : TeamRole.MANAGER),
      );

      const removal = service.assertCanRemoveFromMembership(
        'user-1',
        'membership',
        role,
      );
      await (allowed
        ? expect(removal).resolves.toBeUndefined()
        : expect(removal).rejects.toThrow(ForbiddenException));
    },
  );

  it('refuses a deactivated owner and someone not on the team', async () => {
    findOne.mockResolvedValueOnce(member(TeamRole.OWNER, false));
    await expect(
      service.assertCanManageMembers('user-1', 'team-1'),
    ).rejects.toThrow(ForbiddenException);

    findOne.mockResolvedValueOnce(null);
    await expect(
      service.assertCanManageMembers('user-1', 'team-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('checks the team that the membership belongs to', async () => {
    findOne
      .mockResolvedValueOnce({ ...member(TeamRole.PLAYER), teamId: 'team-2' })
      .mockResolvedValueOnce(null);

    await expect(
      service.assertCanManageMembership('user-1', 'membership-1'),
    ).rejects.toThrow(ForbiddenException);
    expect(findOne.mock.calls[1][0].where).toEqual({
      userId: 'user-1',
      teamId: 'team-2',
    });
  });

  it('reports a membership that does not exist', async () => {
    findOne.mockResolvedValue(null);

    await expect(
      service.assertCanManageMembership('user-1', 'gone'),
    ).rejects.toThrow(NotFoundException);
  });
});
