/** What the app, the TypeORM command line and the tests share. */
import type { PostgresConnectionOptions } from 'typeorm/driver/postgres/PostgresConnectionOptions';

import { entities } from '../entities';

import { migrations } from './migrations';

export const schemaOptions = {
  type: 'postgres',
  entities,
  // Listed, not found by a glob, so that webpack bundles them
  migrations,
  migrationsTableName: 'typeorm_migrations',
  synchronize: false,
} satisfies PostgresConnectionOptions;
