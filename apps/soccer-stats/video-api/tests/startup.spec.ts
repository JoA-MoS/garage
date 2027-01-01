import { Client } from 'pg';

import {
  SECRETS,
  servedSdl,
  spawnApi,
  withBuiltApi,
} from './support/built-api';
import { startPostgres } from './support/postgres';

describe('starting the video API', () => {
  it.each(Object.keys(SECRETS))(
    'refuses to start without %s',
    async (missing) => {
      const api = spawnApi({ ...SECRETS, [missing]: '' });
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
    try {
      await withBuiltApi(postgres, async (url) => {
        const health = await fetch(`${url}/health`);
        expect(await health.json()).toEqual({ status: 'ok' });
        expect(await servedSdl(url)).toContain('federation');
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
      await postgres.stop();
    }
  }, 120_000);
});
