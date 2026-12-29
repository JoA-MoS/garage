import { Client } from 'pg';

import { createDatabaseIfMissing } from '../src/database/create-database';

import { startPostgres } from './support/database';

describe('createDatabaseIfMissing', () => {
  let postgres: Awaited<ReturnType<typeof startPostgres>>;

  beforeAll(async () => {
    postgres = await startPostgres();
  }, 120_000);

  afterAll(() => postgres?.stop());

  const connection = () => ({
    host: postgres.getHost(),
    port: postgres.getPort(),
    username: postgres.getUsername(),
    password: postgres.getPassword(),
    database: 'soccer_video',
  });

  it('creates the database once, then leaves it alone', async () => {
    await expect(createDatabaseIfMissing(connection())).resolves.toBe(true);
    await expect(createDatabaseIfMissing(connection())).resolves.toBe(false);

    const client = new Client({
      connectionString: postgres
        .getConnectionUri()
        .replace(/\/[^/]*$/, '/soccer_video'),
    });
    await client.connect();
    const { rows } = await client.query('SELECT current_database() AS name');
    await client.end();
    expect(rows).toEqual([{ name: 'soccer_video' }]);
  });
});
