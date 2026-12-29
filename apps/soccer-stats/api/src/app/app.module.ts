import { join } from 'path';

import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import {
  GraphQLISODateTime,
  GraphQLModule,
  SubscriptionConfig,
} from '@nestjs/graphql';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Request } from 'express';
import {
  SubgraphDriver,
  SubgraphDriverConfig,
} from '@garage/soccer-stats/api-common';
// @nestjs/apollo's ApolloDriver loads this integration dynamically at
// runtime, so webpack's static analysis (and Nx's generatePackageJson,
// which relies on it) never sees it as used and omits it from the
// production package.json. A direct import forces it to be detected and
// included as a runtime dependency in the built container image.
import '@as-integrations/express5';

import { CalendarProvider } from '../entities/calendar-source.entity';
import { GamesModule } from '../modules/games/games.module';
import { TeamsModule } from '../modules/teams/teams.module';
import { UsersModule } from '../modules/users/users.module';
import { AuthModule } from '../modules/auth/auth.module';
import { GameFormatsModule } from '../modules/game-formats/game-formats.module';
import { EventTypesModule } from '../modules/event-types/event-types.module';
import { GameEventsModule } from '../modules/game-events/game-events.module';
import { TeamMembersModule } from '../modules/team-members/team-members.module';
import { TeamStatsModule } from '../modules/team-stats/team-stats.module';
import { CalendarSyncModule } from '../modules/calendar-sync/calendar-sync.module';
import { FederationModule } from '../modules/federation/federation.module';
import { MyModule } from '../modules/my/my.module';
import { PubSubModule } from '../modules/pubsub/pubsub.module';
import { DataLoadersModule, DataLoadersService } from '../modules/dataloaders';
import {
  ObservabilityModule,
  ApolloObservabilityPlugin,
  LoggingInterceptor,
} from '../modules/observability';
import {
  Authentication,
  AuthenticationService,
} from '../modules/auth/authentication.service';
import {
  ClerkActor,
  ClerkPayload,
  ClerkUser,
} from '../modules/auth/clerk.service';
import { getPgListenConnection } from '../database/pg-listen-connection';
import { nestTypeOrmConfig } from '../database/typeorm.config';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { WarmupController } from './warmup.controller';
import { ConfigController } from './config.controller';
import {
  API_PREFIX,
  isProduction,
  getFederationEnabled,
  getGraphqlIntrospection,
} from './environment';

/** graphql-ws's per-connection storage. */
interface SocketExtra {
  authentication?: Authentication;
}

interface AuthenticatedRequest extends Request {
  user?: ClerkUser;
  clerkPayload?: ClerkPayload;
  actor?: ClerkActor | null;
  isImpersonating?: boolean;
}

@Module({
  imports: [
    // TypeORM must be imported first so entities are available for DataLoaders
    TypeOrmModule.forRoot(nestTypeOrmConfig),
    // DataLoaders module provides batched query infrastructure
    DataLoadersModule,
    // Observability module provides logging, metrics, and monitoring
    ObservabilityModule,
    // GraphQL configured async to inject DataLoadersService and observability plugin
    GraphQLModule.forRootAsync<SubgraphDriverConfig>({
      driver: SubgraphDriver,
      imports: [AuthModule, DataLoadersModule, ObservabilityModule],
      inject: [
        AuthenticationService,
        DataLoadersService,
        ApolloObservabilityPlugin,
      ],
      useFactory: (
        authenticationService: AuthenticationService,
        dataLoadersService: DataLoadersService,
        apolloObservabilityPlugin: ApolloObservabilityPlugin,
      ) => ({
        // Use /api/graphql to match REST controller prefix for consistent routing
        path: `/${API_PREFIX}/graphql`,
        autoSchemaFile: {
          path: join(__dirname, 'schema.gql'),
          federation: 2,
        },
        federationEnabled: getFederationEnabled(),
        sortSchema: true,
        // A subgraph's schema is rebuilt from its text, which loses how these
        // read and write values: an enum needs this if it is a field's default
        // and its values differ from their names. schema.spec.ts tests both.
        resolvers: { DateTime: GraphQLISODateTime, CalendarProvider },
        playground: false,
        plugins: [
          // Add observability plugin for query metrics and slow query detection
          apolloObservabilityPlugin,
          // Add landing page in non-production only
          ...(isProduction()
            ? []
            : [ApolloServerPluginLandingPageLocalDefault()]),
        ],
        introspection: getGraphqlIntrospection(),
        subscriptions: {
          // Periodic ping keeps idle subscriptions (e.g. no goals scored for
          // several minutes) from sitting silent long enough for the ALB or
          // CloudFront to treat the connection as dead and drop it.
          // NestJS's GraphQLWsSubscriptionsConfig type omits `keepAlive`
          // even though it spreads straight through to graphql-ws's
          // useServer(), which does support it — cast around the gap.
          'graphql-ws': {
            keepAlive: 12_000,
            // Tokens last about a minute, so check it once, when the
            // connection opens, and remember the user for its subscriptions.
            // Returning false closes with 4403, which the client retries with
            // a new token.
            onConnect: async ({
              connectionParams,
              extra,
            }: {
              connectionParams?: Record<string, unknown>;
              extra: SocketExtra;
            }) => {
              try {
                extra.authentication = await authenticationService.authenticate(
                  connectionParams?.['authorization'],
                );
                return true;
              } catch {
                return false;
              }
            },
          } as SubscriptionConfig['graphql-ws'],
        },
        context: ({
          req,
          extra,
        }: {
          req?: AuthenticatedRequest;
          extra?: SocketExtra;
        }) => {
          // Create fresh DataLoaders for each request (request-scoped caching)
          const loaders = dataLoadersService.createLoaders();

          // WebSocket subscriptions have no request, so stand in one that
          // carries the user found when the connection opened
          if (!req) {
            return {
              req: { headers: {}, ...extra?.authentication },
              user: null,
              clerkPayload: null,
              actor: null,
              isImpersonating: false,
              loaders,
              extra,
            };
          }
          return {
            req,
            user: req.user,
            clerkPayload: req.clerkPayload,
            actor: req.actor,
            isImpersonating: req.isImpersonating,
            loaders,
          };
        },
      }),
    }),
    PubSubModule.forRoot(getPgListenConnection),
    GamesModule,
    TeamsModule,
    UsersModule,
    AuthModule,
    GameFormatsModule,
    EventTypesModule,
    GameEventsModule,
    TeamMembersModule,
    TeamStatsModule,
    CalendarSyncModule,
    MyModule,
    FederationModule,
  ],
  controllers: [AppController, ConfigController, WarmupController],
  providers: [
    AppService,
    // Register LoggingInterceptor globally for request lifecycle logging
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
  ],
})
export class AppModule {}
