import { EventEmitter, on } from 'node:events';
import { createServer, IncomingMessage } from 'node:http';
import { AddressInfo } from 'node:net';
import { Duplex } from 'node:stream';
import { json } from 'node:stream/consumers';
import { setTimeout as delay } from 'node:timers/promises';

import { buildSubgraphSchema } from '@apollo/subgraph';
import { graphql, GraphQLArgs, GraphQLError, parse } from 'graphql';
import { useServer } from 'graphql-ws/use/ws';
import { WebSocket, WebSocketServer } from 'ws';

import { verifyFakeToken } from './fake-token';

const PATH = '/api/graphql';
const QUERY_MS = 200;
// Less than the 12 to 24 s after which this subgraph itself drops a dead one
const RELEASE_MS = 5_000;

/** Who is asking, and over which subgraph connection. */
type Caller = { user?: string; connection?: number };

/** What a test can make go wrong. */
export interface Faults {
  /** New connections get this instead of an acknowledgement. */
  onConnect?: (socket: WebSocket) => void;
  /** New websockets are never opened, though the machine accepts them. */
  ignoresUpgrades?: boolean;
  /** Subscriptions are refused with this. */
  refusal?: GraphQLError;
  /** The subscription's resolver throws this, as a guard would. */
  thrown?: GraphQLError;
}

export type FakeSubgraph = Awaited<ReturnType<typeof startFakeSubgraph>>;

/**
 * A Federation 2 subgraph that signs people in like the stats API: queries by
 * their header, live updates once, when the connection opens.
 */
export async function startFakeSubgraph({
  name,
  port = 0,
}: {
  name: string;
  port?: number;
}) {
  const events = new EventEmitter().setMaxListeners(0);
  let connections = 0;
  let sent = 0;
  let faults: Faults = {};
  /** The connections under the websockets, until both sides have hung up. */
  const websockets = new Set<Duplex>();

  const sdl = /* GraphQL */ `
    extend schema
      @link(
        url: "https://specs.apollo.dev/federation/v2.3"
        import: ["@shareable"]
      )
    type LiveEvent @shareable {
      user: String!
      connection: Int!
      number: Int!
    }
    type Query {
      ${name}User: String!
    }
    type Subscription {
      ${name}Events: LiveEvent!
    }
  `;
  const resolvers = {
    Query: {
      [`${name}User`]: async (_: unknown, _args: unknown, { user }: Caller) => {
        // Long enough for requests made together to overlap
        await delay(QUERY_MS);
        if (!user) throw new Error('Sign in first');
        return user;
      },
    },
    Subscription: {
      [`${name}Events`]: {
        subscribe: () => {
          if (faults.thrown) throw faults.thrown;
          return on(events, 'event');
        },
        resolve: ([number]: [number], _args: unknown, caller: Caller) => ({
          ...caller,
          number,
        }),
      },
    },
  };
  const schema = buildSubgraphSchema([{ typeDefs: parse(sdl), resolvers }]);

  const listen = async (atPort: number) => {
    const server = createServer(async (request, response) => {
      const { query, variables } = (await json(request)) as {
        query: string;
        variables?: GraphQLArgs['variableValues'];
      };
      const result = await graphql({
        schema,
        source: query,
        variableValues: variables,
        contextValue: { user: userOf(request) } satisfies Caller,
      });
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(result));
    });
    server.on('upgrade', (_request, socket) => {
      websockets.add(socket);
      socket.on('close', () => websockets.delete(socket));
    });
    const sockets = new WebSocketServer({
      server,
      path: PATH,
      verifyClient: ({ req: { socket } }, accept) => {
        if (!faults.ignoresUpgrades) return accept(true);
        // Closes its side too once the gateway hangs up
        socket.on('end', () => socket.end()).resume();
      },
    });
    useServer<Record<string, unknown>, Caller & { socket: WebSocket }>(
      {
        schema,
        // Same settings as the stats API (app.module.ts)
        onConnect: ({ connectionParams, extra }) => {
          if (faults.onConnect) {
            faults.onConnect(extra.socket);
            return new Promise<never>(() => undefined);
          }
          try {
            extra.user = verifyFakeToken(connectionParams?.['authorization']);
            extra.connection = ++connections;
            return true;
          } catch {
            return false;
          }
        },
        onSubscribe: () => faults.refusal && [faults.refusal],
        context: ({ extra: { user, connection } }) => ({ user, connection }),
      },
      sockets,
      12_000,
    );
    await new Promise<void>((resolve) => server.listen(atPort, resolve));
    return { server, sockets };
  };

  let running = await listen(port);
  const boundPort = (running.server.address() as AddressInfo).port;

  const stop = async () => {
    const { server, sockets } = running;
    // Like a crash: no goodbye to whoever is connected
    sockets.clients.forEach((socket) => socket.terminate());
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };

  return {
    name,
    sdl,
    url: `http://localhost:${boundPort}${PATH}`,
    /** Sends the next numbered event to every subscriber. */
    sendEvent: () => events.emit('event', ++sent),
    waitForSubscribers: async (count: number) => {
      while (events.listenerCount('event') !== count) await delay(20);
    },
    /** Replaces the faults there were; without any, all works again. */
    setFaults: (value: Faults = {}) => (faults = value),
    waitForWebsocket: async () => {
      while (websockets.size === 0) await delay(20);
    },
    /** Waits until the gateway has let go of every websocket's connection. */
    waitForRelease: async () => {
      const deadline = Date.now() + RELEASE_MS;
      while (websockets.size > 0) {
        if (Date.now() > deadline) throw new Error('Still connected');
        await delay(20);
      }
    },
    /** Open websockets ignore all they get, even a close, but stay open. */
    goSilent: () =>
      websockets.forEach((socket) =>
        socket.removeAllListeners('data').resume(),
      ),
    stop,
    restart: async () => {
      await stop();
      running = await listen(boundPort);
    },
  };
}

function userOf(request: IncomingMessage): string | undefined {
  try {
    return verifyFakeToken(request.headers.authorization);
  } catch {
    return undefined;
  }
}
