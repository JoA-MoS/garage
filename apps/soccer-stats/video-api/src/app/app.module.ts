import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { schemaOptions } from '../database/schema-options';

import { AppController } from './app.controller';
import { getDatabaseConnection } from './environment';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: () => ({
        ...schemaOptions,
        ...getDatabaseConnection(),
        // One instance, on one computer: migrating at startup needs no lock
        migrationsRun: true,
      }),
    }),
  ],
  controllers: [AppController],
})
export class AppModule {}
