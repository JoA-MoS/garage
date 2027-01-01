import { inspect } from 'node:util';

import { Logger } from '@nestjs/common';
import { FieldNode, Kind, parse, visit } from 'graphql';

import { StatsClient } from '../src/access/stats-client';

import {
  FakeStatsApi,
  membership,
  startFakeStatsApi,
  viewerAnswer,
} from './support/fake-stats-api';
import {
  addGame,
  addMember,
  addTeam,
  addUser,
  startStatsApi,
  StatsApi,
} from './support/stats-api';

const NO_SUCH_ID = '00000000-0000-4000-8000-000000000000';

describe('StatsClient', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  describe('with the real stats API', () => {
    let stats: StatsApi;
    let client: StatsClient;
    let coachId: string;
    let ours: string;
    let theirs: string;
    let gameId: string;

    const as = (clerkId: string) => `Bearer ${stats.tokenFor(clerkId)}`;

    beforeAll(async () => {
      stats = await startStatsApi();
      client = new StatsClient(stats.url);

      const { pool } = stats;
      coachId = await addUser(pool, 'coach');
      ours = await addTeam(pool, 'Lions');
      theirs = await addTeam(pool, 'Bears');
      gameId = await addGame(pool, ours, theirs);
      await addMember(pool, ours, coachId, { role: 'COACH' });
      await addMember(pool, theirs, coachId, { role: 'FAN' });
      for (const jerseyNumber of ['7', '12', 'none', undefined]) {
        const player = await addUser(pool, `player-${jerseyNumber}`);
        const member = await addMember(pool, ours, player, { role: 'PLAYER' });
        await pool.query(
          'UPDATE team_member_roles SET "roleData" = $1 WHERE "teamMemberId" = $2',
          [{ jerseyNumber }, member],
        );
      }
    }, 120_000);

    afterAll(() => stats?.stop());

    it('finds the caller, and the teams whose film they may see', async () => {
      expect(await client.viewer(as('coach'))).toEqual({
        userId: coachId,
        filmTeamIds: new Set([ours]),
      });
    });

    it('reads a game', async () => {
      const game = await client.game(as('coach'), gameId);

      expect(game).toEqual({
        id: gameId,
        playersPerTeam: expect.any(Number),
        teams: expect.arrayContaining([
          { teamId: ours, name: 'Lions' },
          { teamId: theirs, name: 'Bears' },
        ]),
      });
      expect(game.teams).toHaveLength(2);
    });

    it('reads the shirt numbers of a team', async () => {
      const numbers = await client.shirtNumbers(as('coach'), ours);

      expect(numbers.sort((a, b) => a - b)).toEqual([7, 12]);
    });

    it("refuses a stranger's game, and one that does not exist", async () => {
      for (const [who, id] of [
        ['stranger', gameId],
        ['coach', NO_SUCH_ID],
      ]) {
        await expect(client.game(as(who), id)).rejects.toMatchObject({
          extensions: { code: 'FORBIDDEN' },
        });
      }
    });
  });

  describe('with a stand-in', () => {
    const AUTHORIZATION = 'Bearer secret-token';
    let stats: FakeStatsApi;

    beforeEach(async () => {
      stats = await startFakeStatsApi();
    });
    afterEach(() => stats.stop());

    it("asks with the caller's token, and for nothing about people", async () => {
      const client = new StatsClient(stats.url);
      await client.viewer(AUTHORIZATION);
      stats.answer = {
        data: { game: { id: '', format: { playersPerTeam: 9 }, teams: [] } },
      };
      await client.game(AUTHORIZATION, 'game');
      stats.answer = { data: { team: { roster: [] } } };
      await client.shirtNumbers(AUTHORIZATION, 'team');

      expect(stats.requests.map((request) => request.authorization)).toEqual(
        Array(3).fill(AUTHORIZATION),
      );
      expect(stats.requests.flatMap(({ query }) => fieldsOf(query))).toEqual([
        'my.user.id',
        'myTeamMemberships.teamId',
        'myTeamMemberships.isActive',
        'myTeamMemberships.roles.role',
        'game.id',
        'game.format.playersPerTeam',
        'game.teams.teamId',
        'game.teams.team.name',
        'team.roster.jerseyNumber',
      ]);
    });

    it('reads a refusal whatever its HTTP status', async () => {
      Object.assign(stats, { status: 403, answer: errors('FORBIDDEN') });

      await expect(
        new StatsClient(stats.url).game(AUTHORIZATION, 'game'),
      ).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } });
    });

    const errors = (code: string) => ({
      data: null,
      errors: [{ message: 'secret-body', extensions: { code } }],
    });
    it.each<[string, Partial<FakeStatsApi>]>([
      ['fails', { status: 500, answer: 'secret-body' }],
      [
        'fails, though with data',
        { status: 502, answer: viewerAnswer(membership('team', 'COACH')) },
      ],
      ['answers null', { answer: 'null' }],
      [
        'leaves out the teams',
        { answer: { data: { my: { user: { id: 'secret-id' } } } } },
      ],
      ['answers with an error', { answer: errors('INTERNAL_SERVER_ERROR') }],
      // This API has checked the token, so the person need not sign in again
      ['refuses the token', { answer: errors('UNAUTHENTICATED') }],
      [
        'does not know the caller',
        { answer: { data: { ...viewerAnswer().data, my: null } } },
      ],
      ['never answers', { silent: true }],
      ['cannot be reached', { url: 'http://127.0.0.1:1' }],
    ])(
      'is unavailable when stats %s, and gives nothing away',
      async (_name, behaviour) => {
        Object.assign(stats, behaviour);
        const failure = await new StatsClient(stats.url, 200)
          .viewer(AUTHORIZATION)
          .catch((error) => error);

        expect(failure).toMatchObject({
          extensions: { code: 'SERVICE_UNAVAILABLE' },
        });
        expect(warn).toHaveBeenCalledTimes(1);
        const told = inspect([failure, warn.mock.calls], { depth: null });
        expect(told).not.toMatch(/secret/);
      },
    );
  });
});

/** The path of each value that a query asks for. */
function fieldsOf(query: string): string[] {
  const path: string[] = [];
  const fields: string[] = [];
  const enter = (field: FieldNode) => {
    path.push(field.name.value);
    if (!field.selectionSet) fields.push(path.join('.'));
  };
  visit(parse(query), {
    [Kind.FIELD]: { enter, leave: () => void path.pop() },
  });
  return fields;
}
