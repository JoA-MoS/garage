import { Team } from '../../entities/team.entity';
import { TeamMember } from '../../entities/team-member.entity';
import { User } from '../../entities/user.entity';
import { GraphQLContext } from '../dataloaders/graphql-context';
import { TeamFieldsResolver } from '../teams/team-fields.resolver';
import { UserFieldsResolver } from '../users/user-fields.resolver';

import { canSeeUser, visibleUsers } from './team-visibility';

/** coach is on lions; kid is on lions and bears; rival is on bears. */
const TEAMS: Record<string, string[]> = {
  coach: ['lions'],
  kid: ['lions', 'bears'],
  rival: ['bears'],
  loner: [],
};
const membershipsOf = (userId: string) =>
  TEAMS[userId].map(
    (teamId) =>
      ({ userId, teamId, isActive: true, team: { id: teamId } }) as TeamMember,
  );

const contextFor = (userId?: string) =>
  ({
    req: { user: userId ? { id: userId } : undefined },
    loaders: {
      teamMembersByUserIdLoader: {
        load: async (id: string) => membershipsOf(id),
      },
      teamMembersByTeamIdLoader: {
        load: async () => [{ id: 'member', user: person('kid'), roles: [] }],
      },
    },
  }) as unknown as GraphQLContext;

const person = (id: string) =>
  ({ id, email: `${id}@example.test`, dateOfBirth: new Date(0) }) as User;

describe('team visibility', () => {
  const users = new UserFieldsResolver();
  const teams = new TeamFieldsResolver();

  it.each([
    ['coach', 'kid', true],
    ['coach', 'rival', false],
    ['coach', 'loner', false],
    ['loner', 'loner', true],
    [undefined, 'kid', false],
  ])('%s sees %s: %s', async (viewer, target, expected) => {
    const context = contextFor(viewer);
    await expect(canSeeUser(context, target)).resolves.toBe(expected);

    const shown = await users.email(person(target), context);
    expect(shown).toBe(expected ? `${target}@example.test` : null);
    const born = await users.dateOfBirth(person(target), context);
    expect(born !== null).toBe(expected);
  });

  it('returns a birth date read from the database as a date', async () => {
    const kid = { ...person('kid'), dateOfBirth: '2015-04-03' };
    await expect(
      users.dateOfBirth(kid as unknown as User, contextFor('coach')),
    ).resolves.toEqual(new Date('2015-04-03T00:00:00Z'));
  });

  it('filters lists of people', async () => {
    const all = ['coach', 'kid', 'rival', 'loner'].map(person);
    const seen = await visibleUsers(contextFor('coach'), all);
    expect(seen.map((u) => u.id)).toEqual(['coach', 'kid']);
  });

  it("hides a person's other teams", async () => {
    const memberships = (viewer: string) =>
      users
        .teamMemberships(person('kid'), contextFor(viewer))
        .then((list) => list.map((m) => m.teamId));
    await expect(memberships('coach')).resolves.toEqual(['lions']);
    await expect(memberships('kid')).resolves.toEqual(['lions', 'bears']);
  });

  it("lists a team's members only to its members", async () => {
    const lions = { id: 'lions' } as Team;
    await expect(
      teams.teamMembers(lions, contextFor('coach')),
    ).resolves.toHaveLength(1);
    await expect(
      teams.teamMembers(lions, contextFor('rival')),
    ).resolves.toEqual([]);
    // Even when the members were loaded along with the team
    await expect(
      teams.teamMembers(
        { ...lions, teamMembers: membershipsOf('kid') } as Team,
        contextFor('rival'),
      ),
    ).resolves.toEqual([]);
  });
});
