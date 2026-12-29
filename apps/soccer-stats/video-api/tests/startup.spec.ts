import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { Client } from 'pg';

import { startPostgres } from './support/database';

// The built API, so this project's `test` depends on its `build`
const WORKSPACE = join(__dirname, '../../../..');
const API = join(WORKSPACE, 'dist/apps/soccer-stats/video-api/main.js');
// Not a folder, so that an API that was given none can't use a real one
const NO_FOLDER = '/dev/null';
const SECRETS = {
  CLERK_SECRET_KEY: 'sk_test_local',
  VIDEO_WORKER_TOKEN: 'test-worker-token',
  MEDIA_SECRET: 'test-media-secret',
};

function startApi(env: NodeJS.ProcessEnv) {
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

describe('starting the video API', () => {
  it.each(Object.keys(SECRETS))(
    'refuses to start without %s',
    async (missing) => {
      const api = startApi({ ...SECRETS, [missing]: '' });
      const timeout = setTimeout(() => api.process.kill('SIGKILL'), 30_000);

      const [code] = await api.closed;
      clearTimeout(timeout);

      expect(code).toBe(1);
      expect(api.output()).toContain(missing);
      for (const value of Object.values(SECRETS)) {
        expect(api.output()).not.toContain(value);
      }
    },
    40_000,
  );

  it('migrates its database and answers over HTTP and GraphQL', async () => {
    const postgres = await startPostgres();
    const port = await freePort();
    // The API makes and clears folders in there: never the developer's film
    const filmData = await mkdtemp(join(tmpdir(), 'film-startup-'));
    const api = startApi({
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
      const health = () =>
        fetch(`http://localhost:${port}/api/health`).then(
          (response) => response.json(),
          () => undefined,
        );
      const deadline = Date.now() + 60_000;
      let answer = await health();
      while (!answer) {
        if (api.process.exitCode !== null || Date.now() > deadline) {
          throw new Error(`The video API did not start:\n${api.output()}`);
        }
        await delay(100);
        answer = await health();
      }

      expect(answer).toEqual({ status: 'ok' });
      const service = await fetch(`http://localhost:${port}/api/graphql`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: '{ _service { sdl } }' }),
      });
      expect(await service.json()).toEqual({
        data: { _service: { sdl: expect.stringContaining('federation') } },
      });

      const database = new Client({
        connectionString: postgres.getConnectionUri(),
      });
      await database.connect();
      const { rows } = await database.query(
        `SELECT to_regclass('videos')::text AS name`,
      );
      await database.end();
      expect(rows).toEqual([{ name: 'videos' }]);
    } finally {
      api.process.kill('SIGKILL');
      await api.closed;
      await postgres.stop();
      await rm(filmData, { recursive: true });
    }
  }, 120_000);
});

async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  server.close();
  await once(server, 'close');
  return port;
}
