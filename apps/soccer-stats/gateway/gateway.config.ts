import {
  defineConfig,
  GatewayPlugin,
  HTTPTransport,
} from '@graphql-hive/gateway';

import { subgraphSubscriptions } from './src/subgraph-subscriptions';

interface SignInContext {
  /** Sent to the subgraphs, which verify it. */
  subgraphAuthorization?: string;
}

/**
 * The most specific token decides who is asking: the one sent with the
 * operation, else the request's header, else the one from when the browser's
 * socket opened. A bad one is passed on for the subgraph to refuse, for another
 * token could belong to someone else.
 */
const signInPlugin: GatewayPlugin<SignInContext> = {
  onContextBuilding({ context, extendContext }) {
    const extensions = context.params?.extensions ?? {};
    const token =
      'authorization' in extensions
        ? String(extensions['authorization'])
        : (context.request?.headers.get('authorization') ??
          context.connectionParams?.['authorization']);
    extendContext({ subgraphAuthorization: token });
  },
};

/** Without the variable, the supergraph's own address counts. */
const addressFrom = (variable: string) => {
  const location = process.env[variable];
  return location ? { location } : {};
};

export const gatewayConfig = defineConfig<SignInContext>({
  supergraph: process.env['SUPERGRAPH'] ?? './supergraph.graphql',
  port: Number(process.env['PORT'] ?? 3335),
  graphqlEndpoint: '/api/graphql',
  // For HTTP requests, as the video API's own limit. Without it, Hive takes 25 MB.
  maxRequestBodySize: 1024 * 1024,
  plugins: () => [signInPlugin],
  propagateHeaders: {
    fromClientToSubgraphs: ({ context }) => ({
      authorization: context.subgraphAuthorization,
    }),
  },
  transportEntries: {
    stats: addressFrom('STATS_API_URL'),
    video: addressFrom('VIDEO_API_URL'),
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
    ws: subgraphSubscriptions,
  },
});
