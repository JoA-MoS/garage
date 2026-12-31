import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { Client, createClient } from 'graphql-ws';

// The real APIs, run the way their own tests run them. No library holds these.
/* eslint-disable @nx/enforce-module-boundaries */
import { startStatsApi } from '../../../api/tests/support/api-under-test';
import { startFakeSignIn } from '../../../api/tests/support/fake-sign-in';
import {
  addGame,
  addMember,
  addTeam,
  addUser,
} from '../../../api/tests/support/test-data';
import { SECRETS, spawnApi } from '../../../video-api/tests/support/built-api';
import { startPostgres } from '../../../video-api/tests/support/postgres';
/* eslint-enable @nx/enforce-module-boundaries */

import { runGateway } from './gateway-process';

const START_MS = 60_000;
const UPDATE_MS = 20_000;
/** Who `seedGame` makes a coach. */
export const COACH_CLERK_ID = 'user_coach';

export type WholeSystem = Awaited<ReturnType<typeof startWholeSystem>>;

/**
 * Both built APIs, each on a Postgres of its own, behind the real gateway with
 * the committed supergraph. Only the sign-in service is a fake.
 */
export async function startWholeSystem() {
  const cleanUps: (() => Promise<unknown>)[] = [];
  const stop = async () => {
    const errors: unknown[] = [];
    for (const cleanUp of cleanUps.splice(0).reverse()) {
      await cleanUp().catch((error) => errors.push(error));
    }
    if (errors.length) throw errors[0];
  };

  try {
    // One for both APIs, so that they trust the same tokens
    const signIn = await startFakeSignIn();
    cleanUps.push(signIn.stop);
    const stats = await startStatsApi({ CLERK_API_URL: signIn.url });
    cleanUps.push(stats.stop);
    const video = await startVideoApi(signIn.url, stats.url, cleanUps);
    const gateway = await runGateway({
      SUPERGRAPH: './supergraph.graphql',
      STATS_API_URL: stats.url,
      VIDEO_API_URL: `${video}/api/graphql`,
    });
    cleanUps.push(gateway.stop);

    const authorizationOf = (clerkId: string) =>
      `Bearer ${signIn.tokenFor(clerkId)}`;

    return {
      gateway,
      /** The video API itself, for uploads and the worker. */
      videoUrl: video,
      workerAuthorization: `Worker ${SECRETS.VIDEO_WORKER_TOKEN}`,
      /** The stats API's database, to put test data in. */
      statsDatabase: stats.pool,
      authorizationOf,
      /** A browser's socket on the gateway. */
      connect(clerkId: string): Client {
        const client = createClient({
          url: gateway.wsUrl,
          connectionParams: { authorization: authorizationOf(clerkId) },
          retryAttempts: 0,
        });
        cleanUps.push(async () => client.dispose());
        return client;
      },
      stop,
    };
  } catch (error) {
    // What went wrong first is what matters
    await stop().catch(() => undefined);
    throw error;
  }
}

/** The built video API. Gives its address. */
async function startVideoApi(
  signInUrl: string,
  statsUrl: string,
  cleanUps: (() => Promise<unknown>)[],
): Promise<string> {
  const postgres = await startPostgres();
  cleanUps.push(() => postgres.stop());
  // Never the developer's: that one holds real film
  const filmData = await mkdtemp(join(tmpdir(), 'film-whole-'));
  cleanUps.push(() => rm(filmData, { recursive: true }));

  const port = await freePort();
  const url = `http://localhost:${port}`;
  const api = spawnApi({
    ...SECRETS,
    CLERK_API_URL: signInUrl,
    STATS_API_URL: statsUrl,
    GAME_FILM_DATA: filmData,
    PORT: String(port),
    DB_HOST: postgres.getHost(),
    DB_PORT: String(postgres.getPort()),
    DB_USERNAME: postgres.getUsername(),
    DB_PASSWORD: postgres.getPassword(),
    DB_NAME: postgres.getDatabase(),
  });
  cleanUps.push(async () => {
    api.process.kill('SIGKILL');
    await api.closed;
  });

  const isUp = () =>
    fetch(`${url}/api/health`).then(
      ({ ok }) => ok,
      () => false,
    );
  const deadline = Date.now() + START_MS;
  while (!(await isUp())) {
    if (api.process.exitCode !== null || Date.now() > deadline) {
      throw new Error(`The video API did not start:\n${api.output()}`);
    }
    await delay(100);
  }
  return url;
}

/** A game of two teams, and a coach of the first. */
export async function seedGame({ statsDatabase }: WholeSystem) {
  const coachId = await addUser(statsDatabase, COACH_CLERK_ID);
  const teamId = await addTeam(statsDatabase, 'Lions');
  const rivalsId = await addTeam(statsDatabase, 'Bears');
  await addMember(statsDatabase, teamId, coachId, { role: 'COACH' });
  const gameId = await addGame(statsDatabase, teamId, rivalsId);
  return { teamId, rivalsId, gameId };
}

/** Sends one operation and gives its data. */
export async function send<T>(
  url: string,
  authorization: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization },
    body: JSON.stringify({ query, variables }),
  });
  const { data, errors } = await response.json();
  if (errors) throw new Error(`${query}\n${JSON.stringify(errors)}`);
  return data;
}

/** Follows a subscription, keeping what it has seen. */
export function follow<T>(
  client: Client,
  query: string,
  variables: Record<string, unknown>,
) {
  const updates = client.iterate<T>({ query, variables });
  const seen: T[] = [];
  return {
    seen,
    /** The first update from now on that fits. */
    async until(what: string, fits: (data: T) => boolean): Promise<T> {
      let timer: NodeJS.Timeout | undefined;
      const tooLate = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          const last = JSON.stringify(seen.at(-1));
          reject(new Error(`No update with ${what}. The last one: ${last}`));
        }, UPDATE_MS);
      });
      try {
        for (;;) {
          const { value, done } = await Promise.race([updates.next(), tooLate]);
          if (done) throw new Error(`The updates ended before ${what}`);
          if (value.errors) throw new Error(JSON.stringify(value.errors));
          const data = value.data as T;
          seen.push(data);
          if (fits(data)) return data;
        }
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  server.close();
  await once(server, 'close');
  return port;
}
