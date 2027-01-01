import type { NestExpressApplication } from '@nestjs/platform-express';

import { API_PREFIX } from './environment';

/** What the app needs besides its modules. For main.ts and the tests alike. */
export function setUpApp(app: NestExpressApplication): void {
  app.setGlobalPrefix(API_PREFIX);
  // The worker lists every file that a step made. Uploads are not JSON, and
  // have a limit of their own.
  app.useBodyParser('json', { limit: '1mb' });
}
