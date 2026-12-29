import { join } from 'node:path';

import { writeLocalSecrets } from './local-secrets';

const WORKSPACE = join(__dirname, '../../../../..');

writeLocalSecrets(WORKSPACE, process.env)
  .then((report) => {
    console.log(report.join('\n') || 'Nothing to do.');
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
