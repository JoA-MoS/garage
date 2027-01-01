// @vitest-environment node
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';

import { gql } from '@apollo/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocketServer, type WebSocket } from 'ws';

const QUERY = gql`
  subscription Changes($id: ID!) {
    changed(id: $id)
  }
`;

/** What the app has always sent. */
const BEFORE_FILM = {
  operationName: 'Changes',
  operationType: 'subscription',
  query: 'subscription Changes($id: ID!) {\n  changed(id: $id)\n}',
  variables: { id: '1' },
  extensions: {},
};

interface Message {
  id?: string;
  type: string;
  payload?: Record<string, unknown>;
}

const refused = (code: string) => ({
  payload: { errors: [{ message: 'Refused', extensions: { code } }] },
});

/** The real client against a server that records what it is sent. */
describe('subscriptions', () => {
  let server: WebSocketServer;
  let received: Message[];
  /** What the server does with each subscription, in turn; else it says "ok". */
  let answers: ((socket: WebSocket, id: string) => void)[];
  let tokens: number;
  let subscription: { unsubscribe(): void } | undefined;

  const subscribes = () => received.filter(({ type }) => type === 'subscribe');
  const tokensSent = () =>
    subscribes().map(
      ({ payload }) =>
        (payload?.['extensions'] as Record<string, unknown>)?.['authorization'],
    );

  /** As graphql-ws has it. */
  const refuse = (code: string) => (socket: WebSocket, id: string) => {
    const payload = refused(code).payload.errors;
    socket.send(JSON.stringify({ id, type: 'error', payload }));
  };

  /** As the gateway sends it: a result, and then the end. */
  const end =
    (...codes: string[]) =>
    (socket: WebSocket, id: string) => {
      const { payload } = refused(codes[0]);
      payload.errors = codes.flatMap((code) => refused(code).payload.errors);
      socket.send(JSON.stringify({ id, type: 'next', payload }));
      socket.send(JSON.stringify({ id, type: 'complete' }));
    };

  beforeEach(async () => {
    received = [];
    answers = [];
    tokens = 0;
    vi.spyOn(console, 'log').mockReturnValue();
    vi.spyOn(console, 'warn').mockReturnValue();
    vi.spyOn(console, 'error').mockReturnValue();
    server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    await once(server, 'listening');
    server.on('connection', (socket) => {
      socket.on('message', (data) => {
        const message = JSON.parse(String(data)) as Message;
        received.push(message);
        if (message.type === 'connection_init') {
          socket.send(JSON.stringify({ type: 'connection_ack' }));
        }
        if (message.type === 'subscribe') {
          const id = String(message.id);
          const answer = answers.shift();
          if (answer) return answer(socket, id);
          const payload = { data: { changed: 'ok' } };
          socket.send(JSON.stringify({ id, type: 'next', payload }));
        }
      });
    });
  });

  afterEach(async () => {
    subscription?.unsubscribe();
    server.clients.forEach((client) => client.terminate());
    server.close();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  async function subscribe(film: string | undefined) {
    const { port } = server.address() as AddressInfo;
    vi.stubEnv('VITE_API_URL', `http://127.0.0.1:${port}`);
    vi.stubEnv('VITE_FILM', film);
    vi.resetModules();
    const { apolloClient, setTokenGetter } = await import('./apollo-client');
    setTokenGetter(async () => `token-${++tokens}`);

    const results: unknown[] = [];
    subscription = apolloClient
      .subscribe({ query: QUERY, variables: { id: '1' }, errorPolicy: 'all' })
      .subscribe({
        next: ({ data, error }) => results.push(error?.message ?? data),
        error: (error) => results.push(error),
      });
    return results;
  }

  it('without VITE_FILM a subscription carries no extensions', async () => {
    const results = await subscribe(undefined);
    await vi.waitFor(() => expect(results).toEqual([{ changed: 'ok' }]));

    expect(received).toEqual([
      {
        type: 'connection_init',
        payload: { authorization: 'Bearer token-1' },
      },
      { id: expect.any(String), type: 'subscribe', payload: BEFORE_FILM },
    ]);
  });

  it('without VITE_FILM a refused subscription is not repeated', async () => {
    answers = [end('UNAUTHENTICATED')];
    const results = await subscribe(undefined);
    await vi.waitFor(() => expect(results).toEqual(['Refused']));
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(subscribes()).toHaveLength(1);
  });

  describe('with VITE_FILM', () => {
    it('each carries a token of its own', async () => {
      const results = await subscribe('true');
      await vi.waitFor(() => expect(results).toEqual([{ changed: 'ok' }]));
      expect(tokensSent()).toEqual([`Bearer token-${tokens}`]);
    });

    it('sends only what GraphQL defines, for the gateway refuses the rest', async () => {
      const results = await subscribe('true');
      await vi.waitFor(() => expect(results).toEqual([{ changed: 'ok' }]));
      expect(Object.keys(subscribes()[0].payload ?? {}).sort()).toEqual([
        'extensions',
        'operationName',
        'query',
        'variables',
      ]);
    });

    it('a second one on the same socket gets a new token', async () => {
      const results = await subscribe('true');
      await vi.waitFor(() => expect(results).toHaveLength(1));
      const { apolloClient } = await import('./apollo-client');
      const second = apolloClient
        .subscribe({ query: QUERY, variables: { id: '2' } })
        .subscribe({});
      await vi.waitFor(() => expect(subscribes()).toHaveLength(2));
      second.unsubscribe();

      expect(server.clients.size).toBe(1);
      const [first, next] = tokensSent();
      expect(next).toBe(`Bearer token-${tokens}`);
      expect(next).not.toBe(first);
    });

    it('sends an empty token after a sign-out, not the one from before', async () => {
      const results = await subscribe('true');
      await vi.waitFor(() => expect(results).toHaveLength(1));
      const { apolloClient, setTokenGetter } = await import('./apollo-client');
      setTokenGetter(async () => null);
      const second = apolloClient
        .subscribe({ query: QUERY, variables: { id: '2' } })
        .subscribe({});
      await vi.waitFor(() => expect(subscribes()).toHaveLength(2));
      second.unsubscribe();

      // Without one, the gateway would take the socket's, from before
      expect(tokensSent()[1]).toBe('');
    });

    it('a reconnection gets a new token', async () => {
      answers = [(socket) => socket.terminate()];
      const results = await subscribe('true');
      await vi.waitFor(() => expect(results).toEqual([{ changed: 'ok' }]), 9e3);
      const [first, next] = tokensSent();
      expect(next).toBe(`Bearer token-${tokens}`);
      expect(next).not.toBe(first);
    }, 10_000);

    it.each(['UNAUTHENTICATED', 'DOWNSTREAM_SERVICE_ERROR'])(
      'subscribes again after %s, with a new token',
      async (code) => {
        answers = [end(code)];
        const results = await subscribe('true');
        await vi.waitFor(
          () => expect(results).toEqual([{ changed: 'ok' }]),
          5e3,
        );
        const [first, next] = tokensSent();
        expect(next).toBe(`Bearer token-${tokens}`);
        expect(next).not.toBe(first);
      },
      10_000,
    );

    it('subscribes again when the refusal comes as an error message', async () => {
      answers = [refuse('UNAUTHENTICATED')];
      const results = await subscribe('true');
      await vi.waitFor(() => expect(results).toEqual([{ changed: 'ok' }]), 5e3);
    }, 10_000);

    it.each([
      [['FORBIDDEN']],
      [['INTERNAL_SERVER_ERROR']],
      [['UNAUTHENTICATED', 'FORBIDDEN']],
    ])('gives %s to the caller', async (codes) => {
      answers = [end(...codes)];
      const results = await subscribe('true');
      await vi.waitFor(() => expect(results).toHaveLength(1));
      expect(results[0]).toContain('Refused');
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      expect(subscribes()).toHaveLength(1);
    });

    it('gives another error message to the caller', async () => {
      answers = [refuse('FORBIDDEN')];
      const results = await subscribe('true');
      await vi.waitFor(() => expect(results).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      expect(subscribes()).toHaveLength(1);
    });

    it('an update that only lacks a part does not end the subscription', async () => {
      answers = [
        (socket, id) => {
          const { errors } = refused('DOWNSTREAM_SERVICE_ERROR').payload;
          const payload = { data: { changed: null }, errors };
          socket.send(JSON.stringify({ id, type: 'next', payload }));
        },
      ];
      const results = await subscribe('true');
      await vi.waitFor(() => expect(results).toEqual(['Refused']));
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      expect(subscribes()).toHaveLength(1);
    });
  });
});
