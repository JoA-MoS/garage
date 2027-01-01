// @vitest-environment node
import { once } from 'node:events';
import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createLogger, createServer, type ViteDevServer } from 'vite';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';

import { proxyFor, slowUploads } from '../proxy';

const NAMES = ['stats', 'video', 'gateway'] as const;
type Name = (typeof NAMES)[number];

const UPLOAD =
  '/api/film/uploads/5e9d0c1a/part-1.mp4?expires=1&signature=c2lnbmVk';
const MEDIA =
  '/api/film/media/5e9d0c1a/part-1.mp4?expires=1&signature=c2lnbmVk';

const portOf = (server: { address(): unknown } | null) =>
  (server?.address() as AddressInfo).port;

/** Vite's own server in front of three that answer with their name. */
describe.each([
  {
    film: false,
    owners: { graphql: 'stats', upload: 'stats', media: 'stats' },
  },
  {
    film: true,
    owners: { graphql: 'gateway', upload: 'video', media: 'video' },
  },
])('proxy, film: $film', ({ film, owners }) => {
  const servers = {} as Record<Name, Server>;
  let vite: ViteDevServer;
  let log: string;
  const ask = (path: string, init?: RequestInit) =>
    fetch(`http://localhost:${portOf(vite.httpServer)}${path}`, init);

  beforeAll(async () => {
    const targets = {} as Record<Name, string>;
    for (const name of NAMES) {
      const server = createHttpServer((request, response) => {
        response.end(`${name} ${request.method} ${request.url}`);
      }).listen(0, '127.0.0.1');
      await once(server, 'listening');
      new WebSocketServer({ server }).on('connection', (socket) =>
        socket.send(name),
      );
      servers[name] = server;
      targets[name] = `http://127.0.0.1:${portOf(server)}`;
    }
    const note = (...words: unknown[]) => {
      log += `${words.join(' ')}\n`;
    };
    vi.spyOn(console, 'log').mockImplementation(note);
    vi.spyOn(console, 'error').mockImplementation(note);
    vite = await createServer({
      configFile: false,
      root: __dirname,
      optimizeDeps: { noDiscovery: true },
      customLogger: { ...createLogger('silent'), error: note },
      plugins: [slowUploads()],
      server: { port: 0, watch: null, proxy: proxyFor(film, targets) },
    });
    await vite.listen();
  });

  beforeEach(() => {
    log = '';
  });

  afterAll(async () => {
    await vite.close();
    NAMES.forEach((name) => servers[name].close());
    vi.restoreAllMocks();
  });

  it('sends each request to the API that knows it, unchanged', async () => {
    const answers = await Promise.all([
      ask('/api/graphql', { method: 'POST', body: '{}' }),
      ask(UPLOAD, { method: 'PATCH', body: 'film' }),
      ask(MEDIA),
      ask('/api/config/public?a=1'),
    ]);
    expect(await Promise.all(answers.map((answer) => answer.text()))).toEqual([
      `${owners.graphql} POST /api/graphql`,
      `${owners.upload} PATCH ${UPLOAD}`,
      `${owners.media} GET ${MEDIA}`,
      'stats GET /api/config/public?a=1',
    ]);
  });

  it('sends live updates there too', async () => {
    const socket = new WebSocket(
      `ws://localhost:${portOf(vite.httpServer)}/api/graphql`,
    );
    const [message] = await once(socket, 'message');
    socket.close();
    expect(String(message)).toBe(owners.graphql);
  });

  if (!film) {
    it('logs as before', async () => {
      await ask('/api/health?a=1');
      expect(log.replace(/:\d+/, '')).toBe(
        '[Proxy] GET /api/health?a=1 -> http://127.0.0.1/api/health?a=1\n' +
          '[Proxy] GET /api/health?a=1 <- 200\n',
      );
    });
    return;
  }

  it('never ends a slow upload', () => {
    expect(vite.httpServer).toMatchObject({ requestTimeout: 0, timeout: 0 });
  });

  it('logs no query', async () => {
    await ask('/api/health?a=1');
    expect(log).toContain('[Proxy] GET /api/health <- 200');
    expect(log).not.toContain('a=1');
  });

  it('keeps the secrets of a link out of the log', async () => {
    await ask(UPLOAD, { method: 'PATCH', body: 'film' });
    await ask(MEDIA);
    servers.video.close();
    servers.video.closeAllConnections();
    const failed = await ask(UPLOAD, { method: 'PATCH', body: 'film' });

    expect(failed.status).toBe(500);
    expect(log).toContain('[Proxy] PATCH /api/film/uploads/… <- 200');
    expect(log).toContain('[Proxy] GET /api/film/media/… <- 200');
    expect(log).toContain('[Proxy] PATCH /api/film/uploads/… ERROR:');
    expect(log).toContain('http proxy error: /api/film/uploads/…');
    expect(log).not.toMatch(/5e9d0c1a|part-1|expires|signature|c2lnbmVk/);
  });
});
