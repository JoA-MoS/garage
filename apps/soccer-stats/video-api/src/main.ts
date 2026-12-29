/**
 * Soccer Stats Video API: uploaded game film and the jobs that process it.
 */
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app/app.module';
import {
  API_PREFIX,
  assertSecrets,
  getPort,
  useJsonLogging,
} from './app/environment';

const logger = new ConsoleLogger({ json: useJsonLogging() });

async function bootstrap() {
  assertSecrets();
  const app = await NestFactory.create(AppModule, { logger });
  app.setGlobalPrefix(API_PREFIX);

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
