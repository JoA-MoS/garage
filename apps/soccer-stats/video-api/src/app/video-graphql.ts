import { GraphQLModule } from '@nestjs/graphql';
import type { Request } from 'express';

import {
  SubgraphDriver,
  SubgraphDriverConfig,
} from '@garage/soccer-stats/api-common';

import { AccessError } from '../access/access-error';
import { AccessModule } from '../access/access.module';
import { FilmAccess, FilmContext } from '../access/film-access.service';
import { GameType } from '../videos/game-videos.resolver';

import { API_PREFIX, getFederationEnabled } from './environment';

/** What graphql-ws keeps for each connection. */
interface Connection {
  extra: Pick<FilmContext, 'viewer'>;
  connectionParams?: Record<string, unknown>;
}

export const videoGraphQL = GraphQLModule.forRootAsync<SubgraphDriverConfig>({
  driver: SubgraphDriver,
  imports: [AccessModule],
  inject: [FilmAccess],
  useFactory: (access: FilmAccess) => ({
    path: `/${API_PREFIX}/graphql`,
    autoSchemaFile: { federation: 2 },
    // No operation leads to it: only a gateway asks for it
    buildSchemaOptions: { orphanedTypes: [GameType] },
    federationEnabled: getFederationEnabled(),
    playground: false,
    subscriptions: {
      'graphql-ws': {
        // A token lasts about a minute, so stats can't be asked with it later:
        // access is settled here, for as long as the connection lasts
        onConnect: async (connection) => {
          const { extra, connectionParams } = connection as Connection;
          extra.viewer = access.viewer({
            authorization: String(connectionParams?.['authorization']),
          });
          try {
            await extra.viewer;
            return true;
          } catch (error) {
            // Closes with 4403, which means: sign in again. Anything else
            // closes with 4500, so that an outage signs nobody out.
            if (isUnauthenticated(error)) return false;
            throw error;
          }
        },
      },
    },
    context: ({ req, extra }: { req?: Request } & Connection): FilmContext =>
      req
        ? { authorization: req.headers.authorization }
        : { viewer: extra.viewer },
  }),
});

const isUnauthenticated = (error: unknown) =>
  error instanceof AccessError && error.extensions.code === 'UNAUTHENTICATED';
