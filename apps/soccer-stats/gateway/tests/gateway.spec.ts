import { setTimeout as delay } from 'node:timers/promises';

import { Client, createClient } from 'graphql-ws';

import { FakeSubgraph, startFakeSubgraph } from './support/fake-subgraph';
import { fakeToken } from './support/fake-token';
import { startGateway } from './support/gateway-process';

interface LiveEvent {
  user: string;
  connection: number;
  number: number;
}

jest.setTimeout(30_000);

describe('gateway', () => {
  let stats: FakeSubgraph;
  let video: FakeSubgraph;
  let gateway: Awaited<ReturnType<typeof startGateway>>;
  let browsers: Client[] = [];

  beforeAll(async () => {
    stats = await startFakeSubgraph({ name: 'stats' });
    video = await startFakeSubgraph({ name: 'video' });
    gateway = await startGateway(stats, video);
  });

  afterEach(async () => {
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
      extensions: authorization ? { authorization } : undefined,
    });
    for await (const { data, errors } of results) {
      if (errors) throw new Error(JSON.stringify(errors));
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
    await expect(follow(browser, video).next()).rejects.toThrow();
  });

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
    ['still valid', 60_000],
    ['expired', 1_000],
  ])(
    'a restarted subgraph does not hang the client (token %s)',
    async (_state, tokenLifeMs) => {
      const browser = await openBrowser(fakeToken('user-a', tokenLifeMs));
      const follower = follow(browser, video);
      await receive(video, [follower], 1);
      await delay(1_000);

      const ended = follower.next().then(
        ({ done }) => (done ? 'completed' : 'still going'),
        () => 'failed',
      );
      await video.restart();
      expect(
        await Promise.race([ended, delay(15_000, 'hanging', { ref: false })]),
      ).toMatch(/completed|failed/);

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

  it('an idle subscription survives 90 s', async () => {
    const browser = await openBrowser(fakeToken('user-a'));
    const follower = follow(browser, video);
    const next = follower.next();
    await video.waitForSubscribers(1);
    await delay(90_000);
    video.sendEvent();
    expect(await next).toMatchObject({ value: { user: 'user-a' } });
  }, 120_000);
});
