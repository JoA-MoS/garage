import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { servedSdl, withBuiltApi } from './built-api';
import { startPostgres } from './postgres';
import { normalize } from './stats-api';

/** Run by `pnpm nx schema:export soccer-stats-video-api`. */
async function exportSchema() {
  const postgres = await startPostgres();
  try {
    const sdl = await withBuiltApi(postgres, servedSdl);
    writeFileSync(join(__dirname, '../../schema.graphql'), normalize(sdl));
  } finally {
    await postgres.stop();
  }
}

exportSchema().catch((error) => {
  console.error(error);
  process.exit(1);
});
