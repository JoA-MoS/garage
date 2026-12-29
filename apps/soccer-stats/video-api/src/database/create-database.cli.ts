import { getDatabaseConnection } from '../app/environment';

import { createDatabaseIfMissing } from './create-database';

async function main() {
  const connection = getDatabaseConnection();
  const created = await createDatabaseIfMissing(connection);
  console.log(
    `Database ${connection.database} ${created ? 'created' : 'already exists'}.`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
