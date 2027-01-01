import { membership, viewerAnswer } from './support/fake-stats-api';
import { startVideoApi, VideoApi } from './support/video-api';

const FIELDS = 'id teamId name lengthM widthM boxes snapLines';
const LIST = `query ($teamId: ID!) { venues(teamId: $teamId) { ${FIELDS} } }`;
const SAVE = `mutation ($teamId: ID!, $venue: VenueInput!, $id: ID) {
  saveVenue(teamId: $teamId, venue: $venue, id: $id) { ${FIELDS} }
}`;
const DELETE = 'mutation ($id: ID!) { deleteVenue(id: $id) }';

const BOXES = {
  penalty_w: 30,
  penalty_d: 12,
  goal_area_w: 11,
  goal_area_d: 4.5,
  circle_r: 7.3,
  goal_w: 5.6,
};
const VENUE = {
  name: 'North Park',
  lengthM: 72.5,
  widthM: 48,
  boxes: BOXES,
  snapLines: ['touchlines', 'halfway'],
};
const refusedWith = (code: string) => ({ error: { code } });

jest.setTimeout(30_000);

describe('the fields of a team', () => {
  let api: VideoApi;

  beforeAll(async () => {
    api = await startVideoApi();
  }, 120_000);
  afterAll(() => api?.stop());
  beforeEach(() => api.database.query('TRUNCATE venues'));
  afterEach(() => jest.restoreAllMocks());

  const save = (changes: object = {}, { id = '', coachOf = api.team } = {}) =>
    api.graphql(
      SAVE,
      {
        teamId: coachOf,
        venue: { ...VENUE, ...changes },
        ...(id && { id }),
      },
      coachOf,
    );
  const saved = async (changes: object = {}, options = {}) => {
    const { saveVenue, message } = await save(changes, options);
    if (!saveVenue) throw new Error(message);
    return saveVenue;
  };
  const list = async (teamId = api.team) =>
    (await api.graphql(LIST, { teamId }, teamId)).venues;
  const names = async () =>
    (await list()).map(({ name }: { name: string }) => name);

  it('are kept as they were given', async () => {
    const venue = await saved();
    expect(venue).toEqual({
      ...VENUE,
      id: expect.any(String),
      teamId: api.team,
    });
    expect(await list()).toEqual([venue]);
  });

  it('need no boxes', async () => {
    expect((await saved({ boxes: null })).boxes).toBeNull();
    expect((await saved({ name: 'b', boxes: undefined })).boxes).toBeNull();
  });

  it('can be changed and deleted', async () => {
    const { id } = await saved();
    const changed = await saved(
      { name: 'South Park', lengthM: 90, boxes: null, snapLines: [] },
      { id },
    );
    expect(changed).toMatchObject({ id, name: 'South Park', lengthM: 90 });
    expect(await list()).toEqual([changed]);

    expect(await api.graphql(DELETE, { id })).toEqual({ deleteVenue: true });
    expect(await list()).toEqual([]);
  });

  it('come in the order of their names', async () => {
    for (const name of ['field 10', 'Field 2', 'alpha', 'Beta']) {
      await saved({ name });
    }
    expect(await names()).toEqual(['alpha', 'Beta', 'Field 2', 'field 10']);
  });

  describe('belong to the staff of the team', () => {
    it("and to no other team's", async () => {
      const { id } = await saved();
      const { rivals, team } = api;
      for (const answer of [
        await api.graphql(LIST, { teamId: team }, rivals),
        await api.graphql(SAVE, { teamId: team, venue: VENUE }, rivals),
        await api.graphql(SAVE, { teamId: team, venue: VENUE, id }, rivals),
        // A team of their own, with a field that is not
        await api.graphql(SAVE, { teamId: rivals, venue: VENUE, id }, rivals),
        await api.graphql(DELETE, { id }, rivals),
      ]) {
        expect(answer).toMatchObject(refusedWith('FORBIDDEN'));
      }
      expect(await names()).toEqual(['North Park']);
      expect(await list(rivals)).toEqual([]);
    });

    it.each(['GUEST_COACH', 'PLAYER'])('not to a %s', async (role) => {
      const { id } = await saved();
      const authorization = api.authorizationOf(`${role}-only`);
      api.stats.answer = viewerAnswer(membership(api.team, role));
      for (const [query, variables] of [
        [LIST, { teamId: api.team }],
        [SAVE, { teamId: api.team, venue: VENUE }],
        [SAVE, { teamId: api.team, venue: VENUE, id }],
        [DELETE, { id }],
      ] as const) {
        expect(await api.send(authorization, query, variables)).toMatchObject(
          refusedWith('FORBIDDEN'),
        );
      }
      expect(await names()).toEqual(['North Park']);
    });

    it('and never move to another team', async () => {
      const { id } = await saved();
      const authorization = api.authorizationOf('both teams');
      api.stats.answer = viewerAnswer(
        membership(api.team, 'COACH'),
        membership(api.rivals, 'COACH'),
      );
      expect(
        await api.send(authorization, SAVE, {
          teamId: api.rivals,
          venue: VENUE,
          id,
        }),
      ).toMatchObject(refusedWith('FORBIDDEN'));
      expect((await list())[0].teamId).toBe(api.team);
    });

    it.each(['', 'nonsense', '00000000-0000-4000-8000-000000000000'])(
      'and one that is not there (%j) is refused the same way',
      async (id) => {
        for (const answer of [
          await api.graphql(DELETE, { id }),
          await api.graphql(SAVE, { teamId: api.team, venue: VENUE, id }),
        ]) {
          expect(answer).toMatchObject(refusedWith('FORBIDDEN'));
        }
      },
    );
  });

  describe('have a name', () => {
    it('without spaces around it, or several in it', async () => {
      expect((await saved({ name: '  North \n  Park ' })).name).toBe(
        'North Park',
      );
      expect((await saved({ name: ` ${'é'.repeat(80)} ` })).name).toHaveLength(
        80,
      );
    });

    it.each(['', '  \n', 'x'.repeat(81), 'Secret\0Park'])(
      'that is refused if unfit: %j',
      async (name) => {
        const answer = await save({ name });
        expect(answer).toMatchObject(refusedWith('BAD_USER_INPUT'));
        expect(JSON.stringify(answer)).not.toMatch(/Secret|xxx/);
        expect(await list()).toEqual([]);
      },
    );

    it('that no other field of the team has, in capitals or not', async () => {
      const { id } = await saved();
      const other = await saved({ name: 'Other' });
      const taken = refusedWith('VENUE_NAME_TAKEN');
      expect(await save({ name: 'NORTH park ' })).toMatchObject(taken);
      expect(
        await save({ name: 'north park' }, { id: other.id }),
      ).toMatchObject(taken);
      // Its own name is no other's
      expect((await saved({ name: 'NORTH PARK' }, { id })).id).toBe(id);
      expect((await saved({}, { coachOf: api.rivals })).name).toBe(
        'North Park',
      );
    });

    it('that only one gets when two are saved at once', async () => {
      const answers = await Promise.all([1, 2, 3, 4].map(() => save()));
      expect(answers.filter(({ saveVenue }) => saveVenue)).toHaveLength(1);
      expect(
        answers.filter(({ error }) => error?.code === 'VENUE_NAME_TAKEN'),
      ).toHaveLength(3);
    });

    it('that no log ever holds', async () => {
      const written = [process.stdout, process.stderr].map((stream) =>
        jest.spyOn(stream, 'write').mockReturnValue(true),
      );
      await save({ name: 'Secret Park' });
      await save({ name: 'secret park' });
      await save({ name: 'Secret\0Park' });
      await save({ name: 'Secret Park 2', lengthM: 1 });
      const log = written.flatMap(({ mock }) => mock.calls.map(String)).join();
      expect(log).not.toMatch(/secret/i);
    });
  });

  it.each([
    [{ lengthM: 39.9 }, 'lengthM'],
    [{ lengthM: 120.1 }, 'lengthM'],
    [{ widthM: 24.9 }, 'widthM'],
    [{ lengthM: 100, widthM: 80.1 }, 'widthM'],
    [{ lengthM: 50, widthM: 50 }, 'lengthM: must be more than widthM'],
    [{ boxes: {} }, 'boxes'],
    [{ boxes: { ...BOXES, goal_w: undefined } }, 'boxes'],
    [{ boxes: { ...BOXES, goal_w: 0 } }, 'boxes.goal_w'],
    [{ boxes: { ...BOXES, goal_w: '5' } }, 'boxes.goal_w'],
    [{ boxes: { ...BOXES, Secret: 1 } }, 'boxes'],
    [{ boxes: [1] }, 'boxes'],
    [{ snapLines: ['Secret'] }, 'snapLines.0'],
    [{ snapLines: ['halfway', 'halfway'] }, 'snapLines'],
  ])('have sizes as the settings allow, not %j', async (changes, problem) => {
    const answer = await save(changes);
    expect(answer).toMatchObject(refusedWith('BAD_USER_INPUT'));
    expect(answer.message).toContain(problem);
    expect(JSON.stringify(answer)).not.toContain('Secret');
  });

  it('may be as large and as small as the settings allow', async () => {
    await saved({ name: 'a', lengthM: 120, widthM: 80 });
    await saved({ name: 'b', lengthM: 40, widthM: 25 });
  });

  it('change no settings when they change', async () => {
    await api.readyVideo();
    const settings = () =>
      api.database.query('SELECT * FROM game_settings ORDER BY id');
    const before = await settings();
    const { id } = await saved();
    await saved({ lengthM: 100 }, { id });
    await api.graphql(DELETE, { id });
    expect(before).not.toEqual([]);
    expect(await settings()).toEqual(before);
  });
});
