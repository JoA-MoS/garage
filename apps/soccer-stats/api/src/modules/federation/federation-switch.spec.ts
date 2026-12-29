import { startStatsApi, StatsApi } from '../../../tests/support/api-under-test';
import { request } from '../../../tests/support/request';

jest.setTimeout(120_000);

describe('federation in production, with nothing set', () => {
  let api: StatsApi;

  beforeAll(async () => {
    api = await startStatsApi({
      NODE_ENV: 'production',
      CLERK_API_URL: undefined, // refused in production
      DB_SSL: 'false', // the test database has none
    });
  });

  afterAll(() => api?.stop());

  it.each([
    '{ _service { sdl } }',
    '{ _entities(representations: [{ __typename: "Team", id: "x" }]) { __typename } }',
  ])('refuses %s', async (query) => {
    const { data, errors } = await request(api, query);

    expect(data ?? null).toBeNull();
    expect(errors).toMatchObject([
      { extensions: { code: 'FEDERATION_DISABLED' } },
    ]);
  });

  it('still answers an ordinary query', async () => {
    const { data, errors } = await request(api, '{ gameFormats { name } }');

    expect(errors).toBeUndefined();
    expect(data.gameFormats).not.toHaveLength(0);
  });
});
