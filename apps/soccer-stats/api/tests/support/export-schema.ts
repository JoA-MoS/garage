import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { startStatsApi } from './api-under-test';
import { servedSchema } from './served-schema';

/** Run by `pnpm nx schema:export soccer-stats-api`. */
async function exportSchema() {
  const api = await startStatsApi();
  try {
    const file = join(__dirname, '../../schema.graphql');
    writeFileSync(file, await servedSchema(api));
  } finally {
    await api.stop();
  }
}

exportSchema().catch((error) => {
  console.error(error);
  process.exit(1);
});
