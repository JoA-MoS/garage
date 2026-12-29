import { setTimeout as delay } from 'node:timers/promises';

import { createClient } from 'graphql-ws';

import { startStatsApi, StatsApi } from '../../../tests/support/api-under-test';
import { request } from '../../../tests/support/request';
import {
  addGame,
  addMember,
  addTeam,
  addUser,
} from '../../../tests/support/test-data';

type Representation = { __typename: string; id?: unknown; teamId?: string };

const ENTITIES = `
  query ($representations: [_Any!]!) {
    _entities(representations: $representations) {
      __typename
      ... on Game { id teams { team { id } } }
      ... on Team { id name teamMembers { id } }
      ... on TeamMember { id teamId user { email } }
    }
  }
`;
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const GAME = { __typename: 'Game', id: UNKNOWN_ID };

jest.setTimeout(120_000);

/** Lions play Bears. Everyone is on Lions but the rival, who is on Tigers. */
describe('entity lookups', () => {
  let api: StatsApi;
  let lions: string;
  let game: string;
  let member: string;

  beforeAll(async () => {
    api = await startStatsApi();
    const { pool } = api;
    lions = await addTeam(pool, 'Lions');
    const tigers = await addTeam(pool, 'Tigers');
    game = await addGame(pool, lions, await addTeam(pool, 'Bears'));
    const join = async (
      name: string,
      team: string,
      options: Parameters<typeof addMember>[3],
    ) => addMember(pool, team, await addUser(pool, name), options);

    member = await join('coach', lions, { role: 'COACH' });
    await join('fan', lions, { role: 'FAN' });
    await join('former-coach', lions, { role: 'COACH', isActive: false });
    await join('without-role', lions, {});
    await join('rival', tigers, { role: 'OWNER' });
  });

  afterAll(() => api?.stop());

  const lookUp = (
    as: string | undefined,
    ...representations: Representation[]
  ) => request(api, ENTITIES, { as, variables: { representations } });

  /** What a query of the API itself gives this user, or null. */
  const ask = async (as: string, field: string, id: string) => {
    const query = `query ($id: ID!) { ${field}(id: $id) { __typename id } }`;
    const { data } = await request(api, query, { as, variables: { id } });
    return data?.[field] ?? null;
  };

  it.each([
    ['coach', true],
    ['fan', true],
    ['former-coach', false],
    ['without-role', false],
    ['rival', false],
  ])(
    '%s can look up the game: %s, as with the game query',
    async (as, sees) => {
      const { data, errors } = await lookUp(as, {
        __typename: 'Game',
        id: game,
      });

      expect(errors).toBeUndefined();
      expect(data._entities[0]?.id ?? null).toBe(sees ? game : null);
      const asked = await ask(as, 'game', game);
      expect(asked?.id ?? null).toBe(sees ? game : null);
    },
  );

  it.each([
    ['coach', true],
    ['fan', true],
    ['former-coach', false],
    ['without-role', true],
    ['rival', false],
  ])(
    '%s can look up a team member: %s, as with the teamMember query',
    async (as, sees) => {
      const { data, errors } = await lookUp(as, {
        __typename: 'TeamMember',
        id: member,
      });

      expect(errors).toBeUndefined();
      expect(data._entities[0]?.id ?? null).toBe(sees ? member : null);
      const asked = await ask(as, 'teamMember', member);
      expect(asked?.id ?? null).toBe(sees ? member : null);
    },
  );

  it('anyone signed in can look up a team, but only members its people', async () => {
    const team = { __typename: 'Team', id: lions };

    const [rival, fan] = await Promise.all([
      lookUp('rival', team),
      lookUp('fan', team),
    ]);

    expect(rival).toEqual({
      data: { _entities: [{ ...team, name: 'Lions', teamMembers: [] }] },
    });
    expect(fan.data._entities[0].teamMembers).not.toEqual([]);
  });

  it('answers in the order asked, with null for what does not exist', async () => {
    const { data, errors } = await lookUp(
      'coach',
      { __typename: 'TeamMember', id: UNKNOWN_ID },
      { __typename: 'Team', id: lions },
      { __typename: 'Game', id: UNKNOWN_ID },
      { __typename: 'Game', id: game },
    );

    expect(errors).toBeUndefined();
    expect(
      data._entities.map((entity: Representation | null) => entity?.id),
    ).toEqual([undefined, lions, undefined, game]);
  });

  it('gives an error for a team that does not exist', async () => {
    const answer = await lookUp('coach', {
      __typename: 'Team',
      id: UNKNOWN_ID,
    });

    expect(answer).toMatchObject({
      data: { _entities: [null] },
      errors: [{ message: `Team not found: ${UNKNOWN_ID}` }],
    });
  });

  it('believes only the id of what it is given', async () => {
    const tigers = await api.pool.query(
      `SELECT id FROM teams WHERE name = 'Tigers'`,
    );
    const { data } = await lookUp('rival', {
      __typename: 'TeamMember',
      id: member,
      teamId: tigers.rows[0].id,
    });

    expect(data).toEqual({ _entities: [null] });
  });

  it('looks up nothing but games, teams and team members', async () => {
    const answer = await lookUp('coach', { __typename: 'User', id: member });

    expect(answer).toMatchObject({
      data: { _entities: [null] },
      errors: [{ message: expect.stringContaining('not a possible type') }],
    });
  });

  it.each(['Game', 'Team', 'TeamMember'])(
    'refuses to look up a %s when signed out',
    async (__typename) => {
      const id = { Game: game, Team: lions, TeamMember: member }[__typename];

      expect(await lookUp(undefined, { __typename, id })).toMatchObject({
        data: { _entities: [null] },
        errors: [{ extensions: { code: 'UNAUTHENTICATED' } }],
      });
    },
  );

  it('forgets who asked and what was found after each request', async () => {
    const { pool } = api;
    const id = await addMember(pool, lions, await addUser(pool, 'guest'), {
      role: 'FAN',
    });
    const asGuest = () => lookUp('guest', { __typename: 'Game', id: game });

    expect((await asGuest()).data._entities).toMatchObject([{ id: game }]);
    await pool.query('DELETE FROM team_members WHERE id = $1', [id]);
    expect((await asGuest()).data._entities).toEqual([null]);
  });

  it('ten games cost one query', async () => {
    const { pool } = api;
    const bears = await addTeam(pool, 'Bears again');
    const games = await Promise.all(
      Array.from({ length: 10 }, () => addGame(pool, lions, bears)),
    );
    await pool.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
    await pool.query('SELECT pg_stat_statements_reset()');

    const { data } = await lookUp(
      'coach',
      ...games.map((id) => ({ __typename: 'Game', id })),
    );

    expect(data._entities.map(({ id }: { id: string }) => id)).toEqual(games);
    const { rows } = await pool.query(`
      SELECT substring(query FROM 'FROM "(\\w+)"') AS "table",
        sum(calls)::int AS queries
      FROM pg_stat_statements
      WHERE query LIKE 'SELECT%FROM "%'
      GROUP BY 1 ORDER BY 1
    `);
    // One of each: to sign in, to see who may, and to get the games
    expect(rows).toEqual([
      { table: 'game_teams', queries: 1 },
      { table: 'games', queries: 1 },
      { table: 'team_members', queries: 1 },
      { table: 'users', queries: 1 },
    ]);
  });

  it('refuses an expired token', async () => {
    const answer = await request(api, ENTITIES, {
      token: api.tokenFor('coach', -60),
      variables: { representations: [{ __typename: 'Game', id: game }] },
    });

    expect(answer).toMatchObject({
      data: { _entities: [null] },
      errors: [{ extensions: { code: 'UNAUTHENTICATED' } }],
    });
  });

  describe('over a websocket', () => {
    const lookUpGame = async (connectionParams: Record<string, unknown>) => {
      const client = createClient({
        url: api.url.replace('http', 'ws'),
        connectionParams,
        retryAttempts: 0,
      });
      try {
        const answers = client.iterate({
          query: ENTITIES,
          variables: { representations: [{ __typename: 'Game', id: game }] },
        });
        return (await answers.next()).value;
      } finally {
        await client.dispose();
      }
    };

    it.each([
      ['coach', true],
      ['rival', false],
    ])('%s can look up the game: %s', async (as, sees) => {
      const answer = await lookUpGame({
        authorization: `Bearer ${api.tokenFor(as)}`,
      });

      expect(answer.errors).toBeUndefined();
      expect(answer.data._entities[0]?.id ?? null).toBe(sees ? game : null);
    });

    it('refuses to connect when signed out', async () => {
      await expect(lookUpGame({})).rejects.toMatchObject({ code: 4403 });
    });
  });

  it.each([
    ['malformed', 'not-a-uuid'],
    ['missing', undefined],
    ['null', null],
    ['an object', { id: 'x' }],
  ])('an id that is %s spoils only its own lookup', async (_, id) => {
    const { data, errors } = await lookUp(
      'coach',
      { __typename: 'Game', id },
      { __typename: 'Game', id: game },
      { __typename: 'TeamMember', id },
      { __typename: 'TeamMember', id: member },
      { __typename: 'Team', id },
      { __typename: 'Team', id: lions },
    );

    expect(
      data._entities.map((entity: Representation | null) => entity?.id),
    ).toEqual([undefined, game, undefined, member, undefined, lions]);
    // As for ids that do not exist: null, but an error for a team
    expect(errors).toMatchObject([
      { path: ['_entities', 4], message: `Team not found: ${id}` },
    ]);
  });

  // A lookup that failed while nothing waited for it used to stop the API.
  // Last, because then every test after it would fail too.
  describe('keeps running after', () => {
    const missingTeam = { __typename: 'Team', id: UNKNOWN_ID };
    const unknownType = { __typename: 'Nope', id: 'x' };

    it.each<[string, string | undefined, ...unknown[]]>([
      ['a signed-out game, an unknown type', undefined, GAME, unknownType],
      ['a missing team, an unknown type', 'coach', missingTeam, unknownType],
      [
        'a malformed id, an unknown type',
        'coach',
        { __typename: 'Team', id: 'not-a-uuid' },
        unknownType,
      ],
      [
        'a type that cannot be looked up',
        undefined,
        GAME,
        { __typename: 'User' },
      ],
      ['a type that is no object', undefined, GAME, { __typename: 'DateTime' }],
      ['no type', undefined, GAME, { id: 'x' }],
      ['a type that is null', undefined, GAME, { __typename: null }],
      ['a type that is a number', undefined, GAME, { __typename: 1 }],
      ['a type that is an object', undefined, GAME, { __typename: {} }],
      [
        'a type named constructor',
        undefined,
        GAME,
        { __typename: 'constructor' },
      ],
      ['a type named __proto__', undefined, GAME, { __typename: '__proto__' }],
      ['a string', undefined, GAME, 'Game'],
      ['a number', undefined, GAME, 1],
      ['a list', undefined, GAME, []],
      ['null', undefined, GAME, null],
      ['many that are signed out', undefined, GAME, missingTeam, GAME],
      ['many that are missing', 'coach', missingTeam, missingTeam, missingTeam],
    ])('%s', async (_, as, ...representations) => {
      const answer = await request(api, ENTITIES, {
        as,
        variables: { representations },
      });
      await delay(200); // or it might stop just after we look

      expect(answer.errors).not.toHaveLength(0);
      expect(await request(api, '{ __typename }')).toEqual({
        data: { __typename: 'Query' },
      });
    });
  });
});
