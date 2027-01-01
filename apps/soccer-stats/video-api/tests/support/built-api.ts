import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';

// The built API, so a target that starts it depends on this project's `build`
const WORKSPACE = join(__dirname, '../../../../..');
const API = join(WORKSPACE, 'dist/apps/soccer-stats/video-api/main.js');
// Not a folder, so that an API that was given none can't use a real one
const NO_FOLDER = '/dev/null';
export const SECRETS = {
  CLERK_SECRET_KEY: 'sk_test_local',
  VIDEO_WORKER_TOKEN: 'test-worker-token',
  MEDIA_SECRET: 'test-media-secret',
};

export function spawnApi(env: NodeJS.ProcessEnv) {
  // Nothing from process.env: Nx puts the developer's database in there
  const api = spawn(process.execPath, [API], {
    cwd: WORKSPACE,
    env: { LOG_FORMAT: 'json', GAME_FILM_DATA: NO_FOLDER, ...env },
  });
  let output = '';
  api.stdout.on('data', (chunk) => (output += chunk));
  api.stderr.on('data', (chunk) => (output += chunk));
  return {
    process: api,
    closed: once(api, 'close'),
    output: () => output,
  };
}

/** Runs the built API on this Postgres until `use` has ended. */
export async function withBuiltApi<T>(
  postgres: StartedPostgreSqlContainer,
  use: (url: string) => Promise<T>,
): Promise<T> {
  const port = await freePort();
  const url = `http://localhost:${port}/api`;
  // The API makes and clears folders in there: never the developer's film
  const filmData = await mkdtemp(join(tmpdir(), 'film-startup-'));
  const api = spawnApi({
    ...SECRETS,
    GAME_FILM_DATA: filmData,
    PORT: String(port),
    DB_HOST: postgres.getHost(),
    DB_PORT: String(postgres.getPort()),
    DB_USERNAME: postgres.getUsername(),
    DB_PASSWORD: postgres.getPassword(),
    DB_NAME: postgres.getDatabase(),
  });
  try {
    const isUp = () =>
      fetch(`${url}/health`).then(
        ({ ok }) => ok,
        () => false,
      );
    const deadline = Date.now() + 60_000;
    while (!(await isUp())) {
      if (api.process.exitCode !== null || Date.now() > deadline) {
        throw new Error(`The video API did not start:\n${api.output()}`);
      }
      await delay(100);
    }
    return await use(url);
  } finally {
    api.process.kill('SIGKILL');
    await api.closed;
    await rm(filmData, { recursive: true });
  }
}

/** The schema with its federation directives, as a gateway needs it. */
export async function servedSdl(url: string): Promise<string> {
  const response = await fetch(`${url}/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: '{ _service { sdl } }' }),
  });
  const { data } = await response.json();
  return data._service.sdl;
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  server.close();
  await once(server, 'close');
  return port;
}
