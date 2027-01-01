import type { HTTPTransport } from '@graphql-hive/gateway';
import { GraphQLError, type GraphQLFormattedError, print } from 'graphql';
import { CloseCode, createClient } from 'graphql-ws';
import { WebSocket } from 'ws';

const ACKNOWLEDGE_MS = 10_000;
const PING_EVERY_MS = 12_000;
const PONG_MS = 5_000;

const SOCKET_LIMITS = {
  handshakeTimeout: 10_000,
  // After this, a close the subgraph has not answered cuts the connection
  closeTimeout: 2_000,
};

/** Node's own WebSocket waits forever for a silent subgraph to agree to close. */
class SubgraphSocket extends WebSocket {
  constructor(url: string, protocol: string) {
    super(url, protocol, SOCKET_LIMITS);
    // graphql-ws stops listening when it gives up on a socket, and an error
    // that nobody listens for would end the gateway
    this.on('error', () => undefined);
  }
}

/** Close codes a subgraph uses for a missing, bad or expired token. */
const SIGN_IN_REFUSED = [CloseCode.Unauthorized, CloseCode.Forbidden];

/** Close codes a subgraph uses when it cannot read the gateway's messages. */
const MISUNDERSTOOD = [
  CloseCode.BadRequest,
  CloseCode.SubprotocolNotAcceptable,
];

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
      let connected = false;
      let unsubscribed = false;
      const client = createClient({
        url: String(transportEntry.location).replace(/^http/, 'ws'),
        connectionParams: { authorization: context?.subgraphAuthorization },
        webSocketImpl: SubgraphSocket,
        retryAttempts: 0,
        connectionAckWaitTimeout: ACKNOWLEDGE_MS,
        keepAlive: PING_EVERY_MS,
        on: {
          connected: () => {
            connected = true;
          },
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
        if (!unsubscribed) {
          const { code, reason } = describe(failure);
          log.warn(
            { subgraph: subgraphName, code, reason },
            'Live update ended',
          );
        }
        throw errorForClient(failure, subgraphName, connected);
      };
      // Not an async generator: its return() would wait for the next event,
      // so unsubscribing from a quiet game would leave the connection open.
      const explained = {
        [Symbol.asyncIterator]: () => explained,
        next: () => events.next().then(keepErrors, explain),
        return: () => {
          unsubscribed = true;
          return events.return?.();
        },
      };
      // graphql-ws and Hive type the same results slightly differently
      return explained as unknown as AsyncIterable<never>;
    },
};

/**
 * A subgraph's errors inside a result, such as a guard's refusal, are plain
 * objects here, which Hive would mask. As GraphQL errors they reach the client
 * as those of a query do.
 */
function keepErrors<Result extends { value?: { errors?: unknown } }>(
  result: Result,
): Result {
  const errors = result.value?.errors as GraphQLFormattedError[] | undefined;
  if (!errors) return result;
  return {
    ...result,
    value: {
      ...result.value,
      errors: errors.map(
        ({ message, path, extensions }) =>
          new GraphQLError(message, { path, extensions }),
      ),
    },
  };
}

/** graphql-ws throws close events, error events, or a subgraph's list of errors. */
function describe(failure: unknown): { code?: number; reason?: string } {
  if (Array.isArray(failure)) {
    return { reason: failure.map(({ message }) => message).join('; ') };
  }
  const { code, reason, message, error } = failure as Partial<
    CloseEvent & ErrorEvent
  >;
  // The message is empty when a host name has several addresses and all fail
  return { code, reason: reason || message || error?.code };
}

/**
 * Says what happened without the subgraph's own words, which are in the log.
 * DOWNSTREAM_SERVICE_ERROR means that subscribing again may help.
 */
function errorForClient(
  failure: unknown,
  subgraph: string,
  connected: boolean,
): GraphQLError {
  const error = (message: string, code: string) =>
    new GraphQLError(message, { extensions: { code } });

  if (Array.isArray(failure)) {
    return error(
      `${subgraph} refused the subscription`,
      failure[0]?.extensions?.code ?? 'INTERNAL_SERVER_ERROR',
    );
  }
  const code = Number(describe(failure).code);
  if (SIGN_IN_REFUSED.includes(code)) {
    return error('Sign in again', 'UNAUTHENTICATED');
  }
  if (code === CloseCode.InternalServerError) {
    return error(
      `${subgraph} had an internal error`,
      'DOWNSTREAM_SERVICE_ERROR',
    );
  }
  // graphql-ws throws an Error without a code for a message it cannot read; a
  // failed connection gives an error event, which is no Error
  const unreadable = failure instanceof Error && !('code' in failure);
  if (unreadable || MISUNDERSTOOD.includes(code)) {
    return error(`Could not understand ${subgraph}`, 'INTERNAL_SERVER_ERROR');
  }
  return error(
    connected
      ? `Lost the connection to ${subgraph}`
      : `Could not connect to ${subgraph}`,
    'DOWNSTREAM_SERVICE_ERROR',
  );
}
