import { setTimeout as delay } from 'node:timers/promises';

import { GraphQLError } from 'graphql';
import { Client, createClient } from 'graphql-ws';

import {
  FakeSubgraph,
  Faults,
  startFakeSubgraph,
} from './support/fake-subgraph';
import { fakeToken } from './support/fake-token';
import { startGateway } from './support/gateway-process';

interface LiveEvent {
  user: string;
  connection: number;
  number: number;
}

jest.setTimeout(30_000);
// Well under that, so that a test which waits in vain can still clean up
const LOG_MS = 5_000;
// How long the gateway waits for a subgraph to open the websocket
const OPEN_MS = 10_000;

describe('gateway', () => {
  let stats: FakeSubgraph;
  let video: FakeSubgraph;
  let gateway: Awaited<ReturnType<typeof startGateway>>;
  let browsers: Client[] = [];

  beforeAll(async () => {
    stats = await startFakeSubgraph({ name: 'stats' });
    video = await startFakeSubgraph({ name: 'video' });
    gateway = await startGateway(stats, video);
  }, 120_000);

  afterEach(async () => {
    video.setFaults();
    await Promise.all(browsers.map((browser) => browser.dispose()));
    browsers = [];
    await stats.waitForSubscribers(0);
    await video.waitForSubscribers(0);
  });

  afterAll(async () => {
    await gateway?.stop();
    await stats?.stop();
    await video?.stop();
  });

  /** Opens a browser's socket, signed in with the token. */
  async function openBrowser(authorization: string): Promise<Client> {
    const browser = createClient({
      url: gateway.wsUrl,
      connectionParams: { authorization },
      lazy: false,
      retryAttempts: 0,
      onNonLazyError: () => undefined,
    });
    browsers.push(browser);
    await new Promise<void>((resolve) =>
      browser.on('connected', () => resolve()),
    );
    return browser;
  }

  /** Follows a subgraph's events, with a fresh token if one is given. */
  async function* follow(
    browser: Client,
    { name }: FakeSubgraph,
    authorization?: string,
  ): AsyncGenerator<LiveEvent> {
    const results = browser.iterate<Record<string, LiveEvent>>({
      query: `subscription { ${name}Events { user connection number } }`,
      extensions: authorization === undefined ? undefined : { authorization },
    });
    for await (const { data, errors } of results) {
      if (errors) throw Object.assign(new Error(), errors[0]);
      if (data) yield data[`${name}Events`];
    }
  }

  async function query(field: string, authorization?: string) {
    const response = await fetch(gateway.httpUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(authorization && { authorization }),
      },
      body: JSON.stringify({ query: `{ ${field} }` }),
    });
    return response.json();
  }

  /** Sends events one by one and returns what each follower received. */
  async function receive(
    subgraph: FakeSubgraph,
    followers: AsyncGenerator<LiveEvent>[],
    count: number,
  ): Promise<LiveEvent[][]> {
    const received = followers.map((): LiveEvent[] => []);
    for (let i = 0; i < count; i++) {
      // Asking for the first event is what starts a subscription
      const next = followers.map((follower) => follower.next());
      await subgraph.waitForSubscribers(followers.length);
      subgraph.sendEvent();
      const events = await Promise.all(next);
      events.forEach(({ value }, index) => received[index].push(value));
    }
    return received;
  }

  /** Waits until the gateway has logged why it lost a subgraph connection. */
  async function waitForLog(subgraph: FakeSubgraph, reason: string) {
    const entry = new RegExp(`subgraph: "${subgraph.name}"\\s+${reason}`);
    const deadline = Date.now() + LOG_MS;
    while (!entry.test(gateway.output())) {
      if (Date.now() > deadline) {
        throw new Error(`Not logged: ${entry}\n${gateway.output()}`);
      }
      await delay(20);
    }
  }

  it('query forwards the Authorization header', async () => {
    expect(await query('statsUser', fakeToken('user-a'))).toEqual({
      data: { statsUser: 'user-a' },
    });
    expect(await query('videoUser', fakeToken('user-a'))).toEqual({
      data: { videoUser: 'user-a' },
    });
    expect(await query('statsUser')).toMatchObject({
      errors: [{ message: 'Sign in first' }],
    });
  });

  it('two users asking the same at once each get their own answer', async () => {
    const users = ['user-a', 'user-b', 'user-a', 'user-b'];
    const answers = await Promise.all([
      ...users.map((user) => query('videoUser', fakeToken(user))),
      query('videoUser'),
    ]);
    expect(answers.slice(0, 4)).toEqual(
      users.map((user) => ({ data: { videoUser: user } })),
    );
    expect(answers[4]).toMatchObject({
      errors: [{ message: 'Sign in first' }],
    });
  });

  it('subscription delivers events from each subgraph', async () => {
    const browser = await openBrowser(fakeToken('user-a'));
    for (const subgraph of [stats, video]) {
      const [events] = await receive(
        subgraph,
        [follow(browser, subgraph, fakeToken('user-a'))],
        3,
      );
      const first = events[0].number;
      expect(events.map(({ number }) => number)).toEqual([
        first,
        first + 1,
        first + 2,
      ]);
      expect(events.map(({ user }) => user)).toEqual(Array(3).fill('user-a'));
    }
  });

  it('subscription starts after the connection token has expired', async () => {
    const browser = await openBrowser(fakeToken('user-a', 2_000));
    await delay(3_000);
    const [events] = await receive(
      video,
      [follow(browser, video, fakeToken('user-a'))],
      1,
    );
    expect(events).toMatchObject([{ user: 'user-a' }]);
  });

  it('an expired token alone is refused', async () => {
    const browser = await openBrowser(fakeToken('user-a', -1_000));
    await expect(follow(browser, video).next()).rejects.toMatchObject({
      extensions: { code: 'UNAUTHENTICATED' },
    });
    await waitForLog(video, 'code: 4403\\s+reason: "Forbidden"');
  });

  it.each([
    ['later', 60_000, 40_000],
    ['earlier', 40_000, 60_000],
  ])(
    "a subscription's own token decides, though the connection's expires %s",
    async (_when, connectionLifeMs, operationLifeMs) => {
      const browser = await openBrowser(fakeToken('user-a', connectionLifeMs));
      const [events] = await receive(
        video,
        [follow(browser, video, fakeToken('user-b', operationLifeMs))],
        3,
      );
      expect(events.map(({ user }) => user)).toEqual(Array(3).fill('user-b'));
    },
  );

  it.each([
    ['expired', fakeToken('user-b', -1_000)],
    ['unreadable', 'Bearer not-a-token'],
    ['empty', ''],
  ])(
    "an %s token is refused, though the connection's is valid",
    async (_state, authorization) => {
      const browser = await openBrowser(fakeToken('user-a'));
      await expect(
        follow(browser, video, authorization).next(),
      ).rejects.toMatchObject({ extensions: { code: 'UNAUTHENTICATED' } });
    },
  );

  it('two users never share a subgraph connection', async () => {
    const users = ['user-a', 'user-b', 'user-a', 'user-b'];
    const followers = await Promise.all(
      users.map(async (user) =>
        follow(await openBrowser(fakeToken(user)), video, fakeToken(user)),
      ),
    );
    const received = await receive(video, followers, 3);

    received.forEach((events, index) => {
      expect(events.map(({ user }) => user)).toEqual(
        Array(3).fill(users[index]),
      );
    });
    const connectionsOf = (user: string) =>
      received.flat().flatMap((e) => (e.user === user ? [e.connection] : []));
    const shared = connectionsOf('user-a').filter((connection) =>
      connectionsOf('user-b').includes(connection),
    );
    expect(shared).toEqual([]);
  });

  // Tokens last about a minute, so the usual restart finds an expired one
  it.each([
    ['still valid', 60_000, 1_000],
    ['expired', 3_000, 3_500],
  ])(
    'a restarted subgraph does not hang the client (token %s)',
    async (_state, tokenLifeMs, waitMs) => {
      const browser = await openBrowser(fakeToken('user-a', tokenLifeMs));
      const follower = follow(browser, video);
      await receive(video, [follower], 1);
      await delay(waitMs);

      const ended = follower.next().then(
        () => 'still going',
        ({ extensions }) => extensions.code,
      );
      await video.restart();
      expect(
        await Promise.race([ended, delay(15_000, 'hanging', { ref: false })]),
      ).toBe('DOWNSTREAM_SERVICE_ERROR');

      const [events] = await receive(
        video,
        [
          follow(
            await openBrowser(fakeToken('user-a')),
            video,
            fakeToken('user-a'),
          ),
        ],
        1,
      );
      expect(events).toMatchObject([{ user: 'user-a' }]);
    },
  );

  it('a restarted subgraph can be followed again on the same socket', async () => {
    const browser = await openBrowser(fakeToken('user-a'));
    const closed = jest.fn();
    browser.on('closed', closed);
    const follower = follow(browser, video);
    await receive(video, [follower], 1);

    const ended = expect(follower.next()).rejects.toMatchObject({
      extensions: { code: 'DOWNSTREAM_SERVICE_ERROR' },
    });
    await video.restart();
    await ended;

    const again = follow(browser, video, fakeToken('user-a'));
    expect(await receive(video, [again], 1)).toMatchObject([
      [{ user: 'user-a' }],
    ]);
    expect(closed).not.toHaveBeenCalled();
  });

  it('unsubscribing ends the subscription, though the socket stays open', async () => {
    const browser = await openBrowser(fakeToken('user-a'));
    const closed = jest.fn();
    browser.on('closed', closed);
    const follower = follow(browser, video);
    await receive(video, [follower], 1);

    await follower.return(undefined);
    // No event is sent: a quiet game must not keep the subscription either
    await video.waitForSubscribers(0);
    expect(closed).not.toHaveBeenCalled();
  });

  it('a subgraph that never acknowledges does not hang the client', async () => {
    video.setFaults({ onConnect: () => undefined });
    const browser = await openBrowser(fakeToken('user-a'));
    await expect(follow(browser, video).next()).rejects.toMatchObject({
      extensions: { code: 'DOWNSTREAM_SERVICE_ERROR' },
    });
    await waitForLog(video, 'code: 4504');
  });

  it('a subgraph that falls silent before acknowledging does not hang the client', async () => {
    video.setFaults({ onConnect: () => video.goSilent() });
    const browser = await openBrowser(fakeToken('user-a'));
    const ended = follow(browser, video)
      .next()
      .catch(({ message }) => message);
    // The subgraph itself would end the connection after 24 s
    expect(
      await Promise.race([ended, delay(18_000, 'hanging', { ref: false })]),
    ).toBe('Could not connect to video');
    await video.waitForRelease();
  });

  it('unsubscribing lets go of a subgraph that has fallen silent', async () => {
    const follower = follow(await openBrowser(fakeToken('user-a')), video);
    await receive(video, [follower], 1);
    video.goSilent();
    await follower.return(undefined);
    await video.waitForRelease();
  });

  it('unsubscribing while connecting logs no failure', async () => {
    video.setFaults({ ignoresUpgrades: true });
    const browser = await openBrowser(fakeToken('user-a'));
    const logged = gateway.output().length;
    const unsubscribe = browser.subscribe(
      { query: 'subscription { videoEvents { number } }' },
      { next: jest.fn(), error: jest.fn(), complete: jest.fn() },
    );
    await video.waitForWebsocket();
    unsubscribe();
    await delay(OPEN_MS);
    await video.waitForRelease();
    // For a log entry to arrive
    await delay(1_000);
    expect(gateway.output().slice(logged)).not.toContain('Live update ended');
  });

  it('a subgraph that never opens the websocket does not hang the client', async () => {
    video.setFaults({ ignoresUpgrades: true });
    const browser = await openBrowser(fakeToken('user-a'));
    await expect(follow(browser, video).next()).rejects.toMatchObject({
      message: 'Could not connect to video',
      extensions: { code: 'DOWNSTREAM_SERVICE_ERROR' },
    });
    await video.waitForRelease();
  });

  it('a subgraph that is down is reported as such', async () => {
    const browser = await openBrowser(fakeToken('user-a'));
    await video.stop();
    try {
      await expect(follow(browser, video).next()).rejects.toMatchObject({
        message: 'Could not connect to video',
        extensions: { code: 'DOWNSTREAM_SERVICE_ERROR' },
      });
      await waitForLog(video, '[^}]*ECONNREFUSED');
    } finally {
      await video.restart();
    }
  });

  describe('a failure that is no lost connection', () => {
    it.each<[string, (detail: string) => Faults, string, string]>([
      [
        'a refused subscription',
        (detail) => ({ refusal: new GraphQLError(detail) }),
        'video refused the subscription',
        'INTERNAL_SERVER_ERROR',
      ],
      [
        'a refused subscription with a code',
        (detail) => ({
          refusal: new GraphQLError(detail, {
            extensions: { code: 'FORBIDDEN', detail },
          }),
        }),
        'video refused the subscription',
        'FORBIDDEN',
      ],
      [
        // The video API does this while it cannot check who is asking
        'an error in the subgraph',
        (detail) => ({ onConnect: (socket) => socket.close(4500, detail) }),
        'video had an internal error',
        'DOWNSTREAM_SERVICE_ERROR',
      ],
      [
        'an unreadable answer',
        (detail) => ({
          onConnect: (socket) => socket.send(JSON.stringify({ type: detail })),
        }),
        'Could not understand video',
        'INTERNAL_SERVER_ERROR',
      ],
      [
        'a gateway the subgraph cannot read',
        (detail) => ({ onConnect: (socket) => socket.close(4400, detail) }),
        'Could not understand video',
        'INTERNAL_SERVER_ERROR',
      ],
      [
        'a protocol the subgraph does not speak',
        (detail) => ({ onConnect: (socket) => socket.close(4406, detail) }),
        'Could not understand video',
        'INTERNAL_SERVER_ERROR',
      ],
    ])('%s is reported as such', async (what, faults, message, code) => {
      // Such as an address: for the log, not for the client
      const detail = `internal detail of ${what}`;
      video.setFaults(faults(detail));
      const browser = await openBrowser(fakeToken('user-a'));
      const error = await follow(browser, video)
        .next()
        .catch((reason) => reason);
      expect(error).toMatchObject({ message, extensions: { code } });
      expect(JSON.stringify(error)).not.toContain(detail);
      await waitForLog(video, `[^}]*${detail}`);
    });
  });

  it('an error thrown while subscribing keeps its code, as with a query', async () => {
    video.setFaults({
      thrown: new GraphQLError('Not your team', {
        extensions: { code: 'FORBIDDEN' },
      }),
    });
    const browser = await openBrowser(fakeToken('user-a'));
    const results = browser.iterate({
      query: 'subscription { videoEvents { user } }',
    });
    const { value } = await results.next();
    expect(value.errors).toEqual([
      {
        message: 'Not your team',
        path: ['videoEvents'],
        // The gateway names the subgraph, as it does for a query
        extensions: { code: 'FORBIDDEN', serviceName: 'video' },
      },
    ]);
  });

  it('a subgraph that falls silent does not hang the client', async () => {
    const follower = follow(await openBrowser(fakeToken('user-a')), video);
    await receive(video, [follower], 1);
    video.goSilent();
    await expect(follower.next()).rejects.toMatchObject({
      message: 'Lost the connection to video',
      extensions: { code: 'DOWNSTREAM_SERVICE_ERROR' },
    });
    await waitForLog(video, 'code: 4499');
    await video.waitForRelease();
  });

  it('an idle subscription survives 90 s', async () => {
    const browser = await openBrowser(fakeToken('user-a'));
    const follower = follow(browser, video);
    const next = follower.next();
    await video.waitForSubscribers(1);
    await delay(90_000);
    video.sendEvent();
    expect(await next).toMatchObject({ value: { user: 'user-a' } });
  }, 120_000);

  it('never logs a token', () => {
    const [tokenStart] = fakeToken('user-a').replace('Bearer ', '').split('.');
    expect(gateway.output()).toContain('Listening');
    expect(gateway.output()).not.toContain(tokenStart);
  });
});
