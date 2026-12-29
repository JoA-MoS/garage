import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';

import { schemaOptions } from '../../src/database/schema-options';

export const startPostgres = () =>
  new PostgreSqlContainer('postgres:16-alpine').start();

/** A migrated database on a Postgres of its own. Never the developer's. */
export async function testDatabase() {
  const postgres = await startPostgres();
  const dataSource = new DataSource({
    ...schemaOptions,
    url: postgres.getConnectionUri(),
  });
  const stop = async () => {
    try {
      if (dataSource.isInitialized) await dataSource.destroy();
    } finally {
      await postgres.stop();
    }
  };

  try {
    await dataSource.initialize();
    await dataSource.runMigrations();
  } catch (error) {
    await stop();
    throw error;
  }
  return { dataSource, stop };
}
