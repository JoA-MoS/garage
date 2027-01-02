import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PubSubModule } from '@garage/soccer-stats/api-common';

import { schemaOptions } from '../database/schema-options';
import { RunsModule } from '../runs/runs.module';
import { VenuesModule } from '../venues/venues.module';
import { VideosModule } from '../videos/videos.module';

import { AppController } from './app.controller';
import { getDatabaseConnection, getPgListenConnection } from './environment';
import { videoGraphQL } from './video-graphql';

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
    PubSubModule.forRoot(getPgListenConnection, { keepListening: true }),
    videoGraphQL,
    VideosModule,
    RunsModule,
    VenuesModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
