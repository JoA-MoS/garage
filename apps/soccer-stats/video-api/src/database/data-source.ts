/** For the TypeORM command line: the `migration:*` targets. */
import { DataSource } from 'typeorm';

import { getDatabaseConnection } from '../app/environment';

import { schemaOptions } from './schema-options';

export default new DataSource({
  ...schemaOptions,
  ...getDatabaseConnection(),
});
