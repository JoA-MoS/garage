/**
 * Soccer Stats Video API: uploaded game film and the jobs that process it.
 */
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app/app.module';
import { assertSecrets, getPort, useJsonLogging } from './app/environment';
import { setUpApp } from './app/set-up-app';

const logger = new ConsoleLogger({ json: useJsonLogging() });

async function bootstrap() {
  assertSecrets();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger,
  });
  setUpApp(app);

  const port = getPort();
  await app.listen(port);
  logger.log(`Soccer Stats Video API running on port ${port}`, 'Bootstrap');
}

bootstrap().catch((error) => {
  logger.error(
    error instanceof Error ? error.message : String(error),
    'Bootstrap',
  );
  process.exit(1);
});
