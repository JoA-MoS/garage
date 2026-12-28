import type { PgListenConnection } from '@garage/soccer-stats/api-common';

import {
  getDatabaseUrl,
  getDbHost,
  getDbName,
  getDbPassword,
  getDbPort,
  getDbSsl,
  getDbUsername,
} from '../app/environment';

/**
 * Mirrors the connection selection in `typeorm.config.ts`: prefer
 * DATABASE_URL (App Runner/ECS/RDS), falling back to individual vars for
 * local Docker. Kept separate from TypeORM - pg-listen opens its own
 * dedicated client, it does not share TypeORM's pool.
 */
export function getPgListenConnection(): PgListenConnection {
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    return { connectionString: databaseUrl };
  }

  return {
    host: getDbHost(),
    port: getDbPort(),
    user: getDbUsername(),
    password: getDbPassword(),
    database: getDbName(),
    ssl: getDbSsl() ? { rejectUnauthorized: false } : false,
  };
}
