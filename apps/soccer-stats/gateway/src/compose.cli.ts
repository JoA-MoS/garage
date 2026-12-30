import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { composeApis } from './apis';

/** Run by `pnpm nx compose soccer-stats-gateway`. */
const { supergraph, publicSchema } = composeApis();
const write = (file: string, schema: string) =>
  writeFileSync(join(__dirname, '..', file), schema);
write('supergraph.graphql', supergraph);
write('public.graphql', publicSchema);
