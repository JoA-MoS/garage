import { Logger } from '@nestjs/common';

import { ClerkService } from '@garage/soccer-stats/api-common';

import { FilmAccess } from '../src/access/film-access.service';
import { StatsClient } from '../src/access/stats-client';

import {
  FakeStatsApi,
  membership,
  startFakeStatsApi,
  viewerAnswer,
} from './support/fake-stats-api';
import { startFakeSignIn } from './support/stats-api';

const TEAM = 'team-1';

describe('FilmAccess', () => {
  let signIn: Awaited<ReturnType<typeof startFakeSignIn>>;
  let stats: FakeStatsApi;
  let access: FilmAccess;

  const contextOf = (clerkId: string) => ({
    authorization: `Bearer ${signIn.tokenFor(clerkId)}`,
  });

  beforeAll(async () => {
    signIn = await startFakeSignIn();
  });
  afterAll(() => signIn.stop());

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    stats = await startFakeStatsApi();
    access = new FilmAccess(
      new ClerkService({ secretKey: 'sk_test_local', apiUrl: signIn.url }),
      new StatsClient(stats.url),
    );
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await stats.stop();
  });

  it.each(['OWNER', 'MANAGER', 'COACH'])('lets in a %s', async (role) => {
    stats.answer = viewerAnswer(membership(TEAM, role));

    await expect(
      access.assertTeam(contextOf('someone'), TEAM),
    ).resolves.toBeUndefined();
  });

  it.each(['GUEST_COACH', 'PLAYER', 'GUARDIAN', 'FAN'])(
    'refuses a %s',
    async (role) => {
      stats.answer = viewerAnswer(membership(TEAM, role));

      await expect(
        access.assertTeam(contextOf('someone'), TEAM),
      ).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } });
    },
  );

  it('refuses an inactive coach', async () => {
    stats.answer = viewerAnswer(membership(TEAM, 'COACH', false));

    await expect(
      access.assertTeam(contextOf('someone'), TEAM),
    ).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } });
  });

  it("refuses another team's coach", async () => {
    stats.answer = viewerAnswer(membership('team-2', 'COACH'));

    await expect(
      access.assertTeam(contextOf('someone'), TEAM),
    ).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } });
  });

  it('lets no forged token reach the cache', async () => {
    await access.viewer(contextOf('coach'));
    const forger = await startFakeSignIn();
    const forged = forger.tokenFor('coach');
    await forger.stop();

    await expect(
      access.viewer({ authorization: `Bearer ${forged}` }),
    ).rejects.toMatchObject({ extensions: { code: 'UNAUTHENTICATED' } });
    expect(stats.requests).toHaveLength(1);
  });

  it.each([
    ['none', () => undefined],
    ['an empty one', () => ''],
    ['an expired one', () => `Bearer ${signIn.tokenFor('coach', -60)}`],
    ["the worker's scheme", () => `Worker ${signIn.tokenFor('coach')}`],
  ])('refuses a missing or bad token: %s', async (_name, authorization) => {
    await access.viewer(contextOf('coach'));

    await expect(
      access.viewer({ authorization: authorization() }),
    ).rejects.toMatchObject({ extensions: { code: 'UNAUTHENTICATED' } });
    expect(stats.requests).toHaveLength(1);
  });

  it('says that the service is unavailable when stats is down, then recovers', async () => {
    stats.status = 503;
    stats.answer = 'down';
    // The app signs people out when it reads UNAUTHENTICATED
    await expect(access.viewer(contextOf('coach'))).rejects.toMatchObject({
      extensions: { code: 'SERVICE_UNAVAILABLE' },
    });

    stats.status = 200;
    stats.answer = viewerAnswer(membership(TEAM, 'COACH'));
    await access.assertTeam(contextOf('coach'), TEAM);
  });

  it('forgets a role 60 s after stats was asked', async () => {
    const start = Date.now();
    const now = jest.spyOn(Date, 'now').mockReturnValue(start);
    stats.answer = viewerAnswer(membership(TEAM, 'COACH'));
    const context = contextOf('coach');
    // A request keeps its answer, so each of these is a new one
    const ask = () => access.assertTeam({ ...context }, TEAM);
    await ask();
    stats.answer = viewerAnswer();

    now.mockReturnValue(start + 59_999);
    await ask();
    expect(stats.requests).toHaveLength(1);

    now.mockReturnValue(start + 60_000);
    await expect(ask()).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN' },
    });
  });

  it('asks stats once for requests that come together', async () => {
    const viewers = await Promise.all(
      [1, 2, 3].map(() => access.viewer(contextOf('coach'))),
    );

    expect(stats.requests).toHaveLength(1);
    expect(new Set(viewers).size).toBe(1);
  });

  it('keeps people apart', async () => {
    stats.answer = viewerAnswer(membership(TEAM, 'COACH'));
    await access.assertTeam(contextOf('coach'), TEAM);
    stats.answer = viewerAnswer();

    await expect(
      access.assertTeam(contextOf('fan'), TEAM),
    ).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } });
  });

  it('remembers a limited number of people, the latest ones', async () => {
    const clerk = {
      verifyToken: async (token: string) =>
        JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()),
    };
    const client = { viewer: jest.fn().mockResolvedValue({}) };
    access = new FilmAccess(
      clerk as unknown as ClerkService,
      client as unknown as StatsClient,
    );
    const ask = (id: number) => {
      const [header, claims] = [{}, { sub: `person-${id}` }].map((part) =>
        Buffer.from(JSON.stringify(part)).toString('base64url'),
      );
      return access.viewer({ authorization: `Bearer ${header}.${claims}.` });
    };

    for (let id = 0; id <= 1000; id++) await ask(id);
    expect(client.viewer).toHaveBeenCalledTimes(1001);

    await ask(1);
    await ask(1000);
    expect(client.viewer).toHaveBeenCalledTimes(1001);
    await ask(0);
    expect(client.viewer).toHaveBeenCalledTimes(1002);
  });
});
