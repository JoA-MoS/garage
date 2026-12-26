import {
  defineConfig,
  GatewayPlugin,
  HTTPTransport,
} from '@graphql-hive/gateway';
import { print } from 'graphql';
import { createClient } from 'graphql-ws';

import { newestToken } from './src/subscription-token';

interface SignInContext {
  /** Sent to the subgraphs, which verify it. */
  subgraphAuthorization?: string;
}

/**
 * Queries carry their token in a header. Live updates carry one from when the
 * browser's socket opened, which may have expired since, and a fresh one with
 * each subscription.
 */
const signInPlugin: GatewayPlugin<SignInContext> = {
  onContextBuilding({ context, extendContext }) {
    const candidates: unknown[] = [
      context.request?.headers.get('authorization'),
      context.connectionParams?.['authorization'],
      context.params?.extensions?.['authorization'],
    ];
    extendContext({
      subgraphAuthorization: newestToken(
        ...candidates.filter((value) => typeof value === 'string'),
      ),
    });
  },
};

export const gatewayConfig = defineConfig<SignInContext>({
  supergraph: process.env['SUPERGRAPH'] ?? './supergraph.graphql',
  port: Number(process.env['PORT'] ?? 3335),
  graphqlEndpoint: '/api/graphql',
  plugins: () => [signInPlugin],
  propagateHeaders: {
    fromClientToSubgraphs: ({ context }) => ({
      authorization: context.subgraphAuthorization,
    }),
  },
  transportEntries: {
    stats: {
      location:
        process.env['STATS_API_URL'] ?? 'http://localhost:3333/api/graphql',
    },
    video: {
      location:
        process.env['VIDEO_API_URL'] ?? 'http://localhost:3334/api/graphql',
    },
    '*.http': {
      options: {
        // By default, equal queries sent at the same time share one answer,
        // even between users if a plugin adds their token late.
        deduplicateInflightRequests: false,
        subscriptions: {
          kind: 'ws',
          location: '/api/graphql',
        },
      },
    },
  },
  transports: {
    http: HTTPTransport,
    // Hive's own "ws" transport retries a lost or refused connection for over
    // 30 s, silently and with the token it started with. This one tells the
    // browser at once, so it can subscribe again with a fresh token. It also
    // opens a connection per subscription, so no two users can share one.
    ws: {
      getSubgraphExecutor:
        ({ transportEntry }) =>
        ({ context, document, variables }) =>
          createClient({
            url: String(transportEntry.location).replace(/^http/, 'ws'),
            connectionParams: { authorization: context?.subgraphAuthorization },
            retryAttempts: 0,
            // graphql-ws and Hive type the same results slightly differently
          }).iterate({
            query: print(document),
            variables,
          }) as AsyncIterable<never>,
    },
  },
});
