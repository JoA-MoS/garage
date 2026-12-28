import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { Pool } from 'pg';

import { startFakeSignIn } from './fake-sign-in';

// The bundle that gets deployed. A target that starts it, in any project,
// needs `soccer-stats-api:build` in its dependsOn.
const WORKSPACE = join(__dirname, '../../../../..');
const API = join(WORKSPACE, 'dist/apps/soccer-stats/api/main.js');
const START_MS = 60_000;

export type StatsApi = Awaited<ReturnType<typeof startStatsApi>>;

/**
 * Runs the real API, with its migrations, on a Postgres of its own and with a
 * fake sign-in service. It is a separate process, so neither its environment
 * nor its compiler settings mix with those of the tests.
 */
export async function startStatsApi() {
  const cleanUps: (() => Promise<unknown>)[] = [];
  const stop = async () => {
    for (const cleanUp of cleanUps.splice(0).reverse()) await cleanUp();
  };

  try {
    const postgres = await new PostgreSqlContainer('postgres:16-alpine')
      // Lets a test count the queries that a request makes
      .withCommand([
        'postgres',
        '-c',
        'shared_preload_libraries=pg_stat_statements',
      ])
      .start();
    cleanUps.push(() => postgres.stop());
    const databaseUrl = postgres.getConnectionUri();
    const pool = new Pool({ connectionString: databaseUrl });
    cleanUps.push(() => pool.end());

    const signIn = await startFakeSignIn();
    cleanUps.push(signIn.stop);

    // The API writes its schema next to itself, and docker-build may be reading
    // the build folder at the same time, so run a copy
    const folder = await mkdtemp(join(tmpdir(), 'stats-api-'));
    cleanUps.push(() => rm(folder, { recursive: true }));
    await copyFile(API, join(folder, 'main.js'));

    const port = await freePort();
    const api = spawn(process.execPath, ['main.js'], {
      cwd: folder,
      // Nothing from process.env: Nx puts the developer's database in there
      env: {
        NODE_PATH: join(WORKSPACE, 'node_modules'),
        NODE_ENV: 'test',
        PORT: String(port),
        DATABASE_URL: databaseUrl,
        CLERK_SECRET_KEY: 'sk_test_local',
        CLERK_API_URL: signIn.url,
      },
    });
    let output = '';
    api.stdout.on('data', (chunk) => (output += chunk));
    api.stderr.on('data', (chunk) => (output += chunk));
    // Even if Jest stops before stop() is called
    const kill = () => api.kill('SIGKILL');
    process.once('exit', kill);
    cleanUps.push(async () => {
      process.off('exit', kill);
      if (api.exitCode === null && kill()) await once(api, 'exit');
    });

    const isUp = () =>
      fetch(`http://localhost:${port}/api/health`).then(
        ({ ok }) => ok,
        () => false,
      );
    const deadline = Date.now() + START_MS;
    while (!(await isUp())) {
      if (api.exitCode !== null || Date.now() > deadline) {
        throw new Error(`The stats API did not start:\n${output}`);
      }
      await delay(100);
    }

    return {
      url: `http://localhost:${port}/api/graphql`,
      /** Its database, to put test data in. */
      pool,
      /**
       * A sign-in token for the user whose `clerkId` this is. The API creates
       * a user it does not know, as it does in production.
       */
      tokenFor: signIn.tokenFor,
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  server.close();
  await once(server, 'close');
  return port;
}
