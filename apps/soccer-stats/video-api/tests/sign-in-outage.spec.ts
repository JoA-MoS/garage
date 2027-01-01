import { once } from 'node:events';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { inspect } from 'node:util';

import { Logger } from '@nestjs/common';

import { ClerkService } from '@garage/soccer-stats/api-common';

import { FilmAccess } from '../src/access/film-access.service';
import { StatsClient } from '../src/access/stats-client';

import { FakeStatsApi, startFakeStatsApi } from './support/fake-stats-api';
import { startFakeSignIn } from './support/stats-api';

const SECRET_KEY = 'sk_test_local';

// Clerk's library tries for about 4 s to load its keys
jest.setTimeout(30_000);

// In a file of its own, and with the working key server last: once Clerk's
// library has a key, it keeps it for every test of a file
describe('when sign-ins cannot be checked', () => {
  let signIn: Awaited<ReturnType<typeof startFakeSignIn>>;
  let stats: FakeStatsApi;
  let keyServer: Server;
  let keyServerUrl: string;
  /** What the key server does, instead of giving the keys. */
  let failure: { status: number; body: string } | undefined;
  let warn: jest.SpyInstance;

  const accessWith = (apiUrl: string) =>
    new FilmAccess(
      new ClerkService({ secretKey: SECRET_KEY, apiUrl }),
      new StatsClient(stats.url),
    );
  const authorizationOf = (clerkId: string) =>
    `Bearer ${signIn.tokenFor(clerkId)}`;

  beforeAll(async () => {
    signIn = await startFakeSignIn();
    stats = await startFakeStatsApi();
    keyServer = createServer(async (request, response) => {
      if (failure) {
        response.writeHead(failure.status).end(failure.body);
        return;
      }
      const keys = await fetch(`${signIn.url}${request.url}`);
      response.end(await keys.text());
    }).listen(0, '127.0.0.1');
    await once(keyServer, 'listening');
    keyServerUrl = `http://127.0.0.1:${(keyServer.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    keyServer.closeAllConnections();
    keyServer.close();
    await stats.stop();
    await signIn.stop();
  });

  beforeEach(() => {
    stats.requests.length = 0;
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  const refusedKey = JSON.stringify({
    errors: [{ code: 'clerk_key_invalid', message: 'secret-message' }],
  });
  it.each([
    ['is down', { status: 502, body: '<p>secret-message' }, 'sign-in keys'],
    ['fails', { status: 500, body: '{}' }, 'jwk-remote-failed-to-load'],
    [
      'refuses our key',
      { status: 401, body: refusedKey },
      'secret-key-invalid',
    ],
    ['cannot be reached', undefined, 'sign-in keys'],
  ])('is unavailable when the key server %s', async (_name, answer, reason) => {
    failure = answer;
    const authorization = authorizationOf('coach');

    const error = await accessWith(answer ? keyServerUrl : 'http://127.0.0.1:1')
      .viewer({ authorization })
      .catch((caught) => caught);

    expect(error).toMatchObject({
      extensions: { code: 'SERVICE_UNAVAILABLE' },
    });
    expect(warn.mock.calls).toEqual([[expect.stringContaining(reason)]]);
    const told = inspect([error, warn.mock.calls], { depth: null });
    expect(told).not.toMatch(/secret-message/);
    expect(told).not.toContain(SECRET_KEY);
    expect(told).not.toContain(authorization.split(' ')[1]);
    expect(stats.requests).toHaveLength(0);
  });

  // Reading one of these fails without a reason, as a lost connection does
  it.each([
    ['text', 'a.b.c'],
    ['no parts', 'token'],
    ['an empty header', `${encode(null)}.${encode({})}.c`],
    ['no claims', `${encode({ kid: 'test-key' })}.${encode(null)}.c`],
  ])('still blames a token of %s', async (_name, token) => {
    failure = { status: 500, body: '{}' };

    await expect(
      accessWith(keyServerUrl).viewer({ authorization: `Bearer ${token}` }),
    ).rejects.toMatchObject({ extensions: { code: 'UNAUTHENTICATED' } });
    expect(warn).not.toHaveBeenCalled();
  });

  it('remembers neither an outage nor a forged token', async () => {
    const access = accessWith(keyServerUrl);
    const authorization = authorizationOf('coach');
    failure = { status: 500, body: '{}' };
    await expect(access.viewer({ authorization })).rejects.toMatchObject({
      extensions: { code: 'SERVICE_UNAVAILABLE' },
    });

    failure = undefined;
    warn.mockClear();
    const debug = jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    const forger = await startFakeSignIn();
    const forged = forger.tokenFor('coach');
    await forger.stop();
    await expect(
      access.viewer({ authorization: `Bearer ${forged}` }),
    ).rejects.toMatchObject({ extensions: { code: 'UNAUTHENTICATED' } });
    expect(warn).not.toHaveBeenCalled();
    expect(debug.mock.calls).toEqual([
      [expect.stringContaining('token-invalid-signature')],
    ]);
    expect(stats.requests).toHaveLength(0);

    await expect(access.viewer({ authorization })).resolves.toMatchObject({
      userId: 'stats-user',
    });
    expect(stats.requests).toHaveLength(1);
  });
});

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}
