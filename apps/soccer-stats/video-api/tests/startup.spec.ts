import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { Client } from 'pg';

import { startPostgres } from './support/database';

// The built API, so this project's `test` depends on its `build`
const WORKSPACE = join(__dirname, '../../../..');
const API = join(WORKSPACE, 'dist/apps/soccer-stats/video-api/main.js');
const SECRETS = {
  CLERK_SECRET_KEY: 'sk_test_local',
  VIDEO_WORKER_TOKEN: 'test-worker-token',
  MEDIA_SECRET: 'test-media-secret',
};

function startApi(env: NodeJS.ProcessEnv) {
  // Nothing from process.env: Nx puts the developer's database in there
  const api = spawn(process.execPath, [API], {
    cwd: WORKSPACE,
    env: { LOG_FORMAT: 'json', ...env },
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
    const api = startApi({
      ...SECRETS,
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
