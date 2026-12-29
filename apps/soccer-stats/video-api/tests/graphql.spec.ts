import { AddressInfo } from 'node:net';

import { INestApplication, Logger, Module, UseGuards } from '@nestjs/common';
import {
  Context,
  Mutation,
  Query,
  Resolver,
  Subscription,
} from '@nestjs/graphql';
import { NestFactory } from '@nestjs/core';
import { createClient } from 'graphql-ws';

import { AccessModule } from '../src/access/access.module';
import { FilmAccess, FilmContext } from '../src/access/film-access.service';
import { SignedInGuard } from '../src/access/signed-in.guard';
import { WorkerGuard } from '../src/access/worker.guard';
import { videoGraphQL } from '../src/app/video-graphql';

import {
  FakeStatsApi,
  membership,
  startFakeStatsApi,
  viewerAnswer,
} from './support/fake-stats-api';
import { startFakeSignIn } from './support/stats-api';

const TEAM = 'team-1';
const WORKER_TOKEN = 'test-worker-token';

@Resolver()
class FilmResolver {
  constructor(private readonly access: FilmAccess) {}

  @Query(() => String)
  @UseGuards(SignedInGuard)
  async film(@Context() context: FilmContext) {
    await this.access.assertTeam(context, TEAM);
    return 'film';
  }

  @Mutation(() => String)
  @UseGuards(WorkerGuard)
  work() {
    return 'work';
  }

  @Subscription(() => String)
  @UseGuards(SignedInGuard)
  async *filmUpdated(@Context() context: FilmContext) {
    await this.access.assertTeam(context, TEAM);
    yield { filmUpdated: 'update' };
  }
}

@Module({ imports: [AccessModule, videoGraphQL], providers: [FilmResolver] })
class TestModule {}

describe('signing in to the video API', () => {
  const before = process.env;
  let signIn: Awaited<ReturnType<typeof startFakeSignIn>>;
  let stats: FakeStatsApi;
  let app: INestApplication;
  let port: number;

  const as = (clerkId: string) => `Bearer ${signIn.tokenFor(clerkId)}`;

  // One for all tests, for Clerk's library keeps its key
  beforeAll(async () => {
    signIn = await startFakeSignIn();
  });
  afterAll(() => signIn.stop());

  beforeEach(async () => {
    stats = await startFakeStatsApi();
    stats.answer = viewerAnswer(membership(TEAM, 'COACH'));
    process.env = {
      ...before,
      CLERK_SECRET_KEY: 'sk_test_local',
      CLERK_API_URL: signIn.url,
      STATS_API_URL: stats.url,
      VIDEO_WORKER_TOKEN: WORKER_TOKEN,
    };
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    // Apollo says that it traces for a gateway
    jest.spyOn(console, 'info').mockImplementation();
    app = await NestFactory.create(TestModule, { logger: ['error', 'warn'] });
    await app.listen(0);
    port = (app.getHttpServer().address() as AddressInfo).port;
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    process.env = before;
    await app?.close();
    await stats?.stop();
  });

  async function request(query: string, authorization?: string) {
    const response = await fetch(`http://localhost:${port}/api/graphql`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(authorization && { authorization }),
      },
      body: JSON.stringify({ query }),
    });
    const { data, errors } = await response.json();
    return errors ? errors[0].extensions.code : data;
  }

  /** The first update, or how the connection or subscription was refused. */
  async function subscribe(authorization: string) {
    // As the gateway connects
    const client = createClient({
      url: `ws://localhost:${port}/api/graphql`,
      connectionParams: { authorization },
      retryAttempts: 0,
    });
    try {
      const updates = client.iterate({ query: 'subscription { filmUpdated }' });
      const { value } = await updates.next();
      return value.errors ? value.errors[0].extensions.code : value.data;
    } catch (failure) {
      // The errors of a subscription, or the event that closed the connection
      return Array.isArray(failure)
        ? failure[0].extensions.code
        : (failure as CloseEvent).code;
    } finally {
      await client.dispose();
    }
  }

  it("takes a person's token for a person's operation only", async () => {
    expect(await request('{ film }', as('coach'))).toEqual({ film: 'film' });
    expect(await request('mutation { work }', as('coach'))).toBe(
      'UNAUTHENTICATED',
    );
  });

  it("takes the worker's token for the worker's operation only", async () => {
    const worker = `Worker ${WORKER_TOKEN}`;

    expect(await request('mutation { work }', worker)).toEqual({
      work: 'work',
    });
    expect(await request('{ film }', worker)).toBe('UNAUTHENTICATED');
  });

  it.each([
    undefined,
    'Worker',
    'Worker wrong',
    WORKER_TOKEN,
    `Bearer ${WORKER_TOKEN}`,
  ])('refuses "%s" everywhere', async (authorization) => {
    expect(await request('mutation { work }', authorization)).toBe(
      'UNAUTHENTICATED',
    );
    expect(await request('{ film }', authorization)).toBe('UNAUTHENTICATED');
  });

  it('tells a fan apart from someone who is signed out', async () => {
    stats.answer = viewerAnswer(membership(TEAM, 'FAN'));

    expect(await request('{ film }', as('fan'))).toBe('FORBIDDEN');
    expect(await subscribe(as('fan'))).toBe('FORBIDDEN');
  });

  it('fixes access when a connection opens', async () => {
    expect(await subscribe(as('coach'))).toEqual({ filmUpdated: 'update' });
    expect(stats.requests).toHaveLength(1);
  });

  it.each([
    ['no', () => ''],
    ['an expired', () => `Bearer ${signIn.tokenFor('coach', -60)}`],
    ["the worker's", () => `Worker ${WORKER_TOKEN}`],
  ])('refuses a connection with %s token', async (_name, authorization) => {
    // The gateway turns this code into UNAUTHENTICATED
    expect(await subscribe(authorization())).toBe(4403);
  });

  it('does not blame the token when stats is down', async () => {
    stats.answer = 'down';
    // graphql-ws reports what it closes a connection for
    const report = jest.spyOn(console, 'error').mockImplementation();

    expect(await request('{ film }', as('coach'))).toBe('SERVICE_UNAVAILABLE');
    expect(await subscribe(as('coach'))).toBe(4500);
    expect(report).toHaveBeenCalledTimes(1);
  });
});
