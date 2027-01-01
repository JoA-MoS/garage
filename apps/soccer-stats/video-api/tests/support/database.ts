import { setTimeout as sleep } from 'node:timers/promises';

import { DataSource } from 'typeorm';

import { schemaOptions } from '../../src/database/schema-options';

import { startPostgres } from './postgres';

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

/** Until this many statements wait for a lock. */
export async function waitForLocks(
  dataSource: DataSource,
  count = 1,
): Promise<void> {
  for (let i = 0; i < 250; i++) {
    const [{ blocked }] = await dataSource.query(
      `SELECT count(*)::int AS blocked FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (blocked >= count) return;
    await sleep(20);
  }
  throw new Error(`There are not ${count} statements that wait for a lock`);
}
