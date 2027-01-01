import { Client } from 'pg';

interface Connection {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

/** Whether it had to. Postgres has no CREATE DATABASE IF NOT EXISTS. */
export async function createDatabaseIfMissing({
  username,
  database,
  ...server
}: Connection): Promise<boolean> {
  // `postgres` is the database that every server has
  const client = new Client({
    ...server,
    user: username,
    database: 'postgres',
  });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [database],
    );
    if (rowCount) return false;
    await client.query(`CREATE DATABASE ${client.escapeIdentifier(database)}`);
    return true;
  } finally {
    await client.end();
  }
}
