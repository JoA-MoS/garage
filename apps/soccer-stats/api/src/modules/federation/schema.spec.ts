import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import {
  buildClientSchema,
  buildSchema,
  findBreakingChanges,
  findDangerousChanges,
  getIntrospectionQuery,
  GraphQLSchema,
  introspectionFromSchema,
  lexicographicSortSchema,
} from 'graphql';
import { createClient } from 'graphql-ws';

import { startStatsApi, StatsApi } from '../../../tests/support/api-under-test';
import { request } from '../../../tests/support/request';
import { normalize, servedSchema } from '../../../tests/support/served-schema';
import {
  addGame,
  addMember,
  addTeam,
  addUser,
} from '../../../tests/support/test-data';

const PROJECT = join(__dirname, '../../..');
const read = (file: string) => readFileSync(join(PROJECT, file), 'utf8');

/** All that a client can see of each type, whatever the order. */
function typesOf(schema: GraphQLSchema) {
  const { types } = introspectionFromSchema(lexicographicSortSchema(schema), {
    inputValueDeprecation: true,
  }).__schema;
  return new Map(types.map((type) => [type.name, type]));
}

jest.setTimeout(120_000);

describe('the schema', () => {
  // The app calls this API directly, and an older version of the app may be
  // open on someone's phone, so becoming a subgraph may change nothing in it.
  const before = buildSchema(read('tests/schema-before-federation.graphql'));
  let api: StatsApi;
  let after: GraphQLSchema;

  beforeAll(async () => {
    api = await startStatsApi();
    const { data } = await request(
      api,
      getIntrospectionQuery({ inputValueDeprecation: true }),
    );
    after = buildClientSchema(data);
  });

  afterAll(() => api?.stop());

  it('has no breaking or dangerous changes', () => {
    expect(findBreakingChanges(before, after)).toEqual([]);
    expect(findDangerousChanges(before, after)).toEqual([]);
  });

  it('adds only what a subgraph needs', () => {
    const typesBefore = typesOf(before);
    const typesAfter = typesOf(after);

    const added = [...typesAfter.keys()].filter((n) => !typesBefore.has(n));
    expect(added).toEqual([
      '_Any',
      '_Entity',
      '_Service',
      // Used by @key and @link, the directives of a subgraph
      'federation__FieldSet',
      'link__Import',
      'link__Purpose',
    ]);

    const query = typesAfter.get('Query');
    if (query?.kind !== 'OBJECT') throw new Error('Query is missing');
    typesAfter.set('Query', {
      ...query,
      fields: query.fields.filter(
        ({ name }) => !['_entities', '_service'].includes(name),
      ),
    });
    // Descriptions, nullability, defaults and deprecations included
    for (const [name, type] of typesBefore) {
      expect(typesAfter.get(name)).toEqual(type);
    }
  });

  it('offers only games, teams and team members to other subgraphs', () => {
    expect(typesOf(after).get('_Entity')).toMatchObject({
      possibleTypes: [
        { name: 'Game' },
        { name: 'Team' },
        { name: 'TeamMember' },
      ],
    });
  });

  it('is the one in schema.graphql', async () => {
    // Out of date? Run `pnpm nx schema:export soccer-stats-api`
    expect(normalize(read('schema.graphql'))).toBe(await servedSchema(api));
  });

  // The subgraph's schema is rebuilt from its text, which leaves out how the
  // code reads and writes a value. A schema can't show that, so use some.
  describe('values', () => {
    let teamId: string;
    let gameId: string;

    beforeAll(async () => {
      const { pool } = api;
      teamId = await addTeam(pool, 'Lions');
      const coach = await addUser(pool, 'coach');
      await addMember(pool, teamId, coach, { role: 'OWNER' });
      gameId = await addGame(pool, teamId, await addTeam(pool, 'Bears'));
    });

    it('fills in the default of an enum', async () => {
      const answer = await request(
        api,
        `mutation ($input: CreateCalendarSourceInput!) {
          createTeamCalendarSource(input: $input) { provider }
        }`,
        {
          as: 'coach',
          variables: {
            input: {
              teamId,
              feedUrl: 'https://calendar.playmetrics.com/test.ics',
              enabled: false, // or the API would fetch it
            },
          },
        },
      );
      expect(answer).toEqual({
        data: { createTeamCalendarSource: { provider: 'PLAYMETRICS' } },
      });
    });

    it('delivers a live update, with its dates as before', async () => {
      const scheduledStart = '2030-05-04T09:30:00.000Z';
      await api.pool.query('UPDATE games SET "scheduledStart" = $1', [
        scheduledStart,
      ]);
      const browser = createClient({
        url: api.url.replace('http', 'ws'),
        connectionParams: { authorization: `Bearer ${api.tokenFor('coach')}` },
      });
      const updates = browser.iterate({
        query: `subscription ($gameId: ID!) {
          gameUpdated(gameId: $gameId) { id durationMinutes scheduledStart }
        }`,
        variables: { gameId },
      });
      const update = updates.next();

      // Nothing tells when the subscription has started, so keep trying
      while (!(await Promise.race([update, delay(100)]))) {
        const answer = await request(
          api,
          `mutation ($id: ID!) {
            updateGame(id: $id, updateGameInput: { duration: 50 }) {
              scheduledStart
            }
          }`,
          { as: 'coach', variables: { id: gameId } },
        );
        expect(answer).toEqual({ data: { updateGame: { scheduledStart } } });
      }

      // Postgres carries a live update as JSON, in which a date is a string,
      // and the API has always answered null for those, with an error
      expect((await update).value).toMatchObject({
        data: {
          gameUpdated: {
            id: gameId,
            durationMinutes: 50,
            scheduledStart: null,
          },
        },
        errors: [{ path: ['gameUpdated', 'scheduledStart'] }],
      });
      await browser.dispose();
    });
  });
});
