import type { HTTPTransport } from '@graphql-hive/gateway';
import { GraphQLError, print } from 'graphql';
import { createClient } from 'graphql-ws';

const ACKNOWLEDGE_MS = 10_000;
const PING_EVERY_MS = 12_000;
const PONG_MS = 5_000;

/** Close codes a subgraph uses for a missing, bad or expired token. */
const REFUSED = [4401, 4403];

/**
 * Carries live updates from the subgraphs, in place of Hive's own "ws"
 * transport. That one retries a lost or refused connection for over 30 s,
 * silently and with the token it started with. This one tells the browser at
 * once, so it can subscribe again with a fresh token. It also opens a
 * connection per subscription, so no two users can share one.
 */
export const subgraphSubscriptions: Pick<
  typeof HTTPTransport,
  'getSubgraphExecutor'
> = {
  getSubgraphExecutor:
    ({ transportEntry, subgraphName, log }) =>
    ({ context, document, variables }) => {
      let pongTimeout: NodeJS.Timeout;
      const client = createClient({
        url: String(transportEntry.location).replace(/^http/, 'ws'),
        connectionParams: { authorization: context?.subgraphAuthorization },
        retryAttempts: 0,
        connectionAckWaitTimeout: ACKNOWLEDGE_MS,
        keepAlive: PING_EVERY_MS,
        on: {
          // graphql-ws sends the pings but does nothing when no pong comes
          ping: (received) => {
            if (!received) {
              pongTimeout = setTimeout(() => client.terminate(), PONG_MS);
            }
          },
          pong: (received) => {
            if (received) clearTimeout(pongTimeout);
          },
          closed: () => clearTimeout(pongTimeout),
        },
      });
      const events = client.iterate({ query: print(document), variables });

      const explain = (failure: unknown): never => {
        const { code, reason } = describe(failure);
        log.warn({ subgraph: subgraphName, code, reason }, 'Live update ended');
        throw REFUSED.includes(Number(code))
          ? new GraphQLError('Sign in again', {
              extensions: { code: 'UNAUTHENTICATED' },
            })
          : new GraphQLError(`Lost the connection to ${subgraphName}`, {
              extensions: { code: 'DOWNSTREAM_SERVICE_ERROR' },
            });
      };
      // Not an async generator: its return() would wait for the next event,
      // so unsubscribing from a quiet game would leave the connection open.
      const explained = {
        [Symbol.asyncIterator]: () => explained,
        next: () => events.next().catch(explain),
        return: () => events.return?.(),
      };
      // graphql-ws and Hive type the same results slightly differently
      return explained as unknown as AsyncIterable<never>;
    },
};

/** graphql-ws throws close events, error events, or a subgraph's list of errors. */
function describe(failure: unknown): { code?: number; reason?: string } {
  if (Array.isArray(failure)) {
    return { reason: failure.map(({ message }) => message).join('; ') };
  }
  const { code, reason, message } = failure as Partial<CloseEvent & Error>;
  return { code, reason: reason || message };
}
