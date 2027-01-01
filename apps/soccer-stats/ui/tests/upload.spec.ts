import { randomBytes } from 'node:crypto';
import { statSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { FileStore } from '@tus/file-store';
import { Server } from '@tus/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createUploads } from '../src/app/film/upload/upload-store';
import type { KeptUpload, Uploads } from '../src/app/film/upload/upload-store';

// The one that the app gets. Here, without a browser, it would be another
vi.mock('tus-js-client', () =>
  vi.importActual('tus-js-client/lib.esm/browser/index.js'),
);

const HOUR = 3_600_000;
const bytesOf = [30_000_000, 20_000_000].map((size) =>
  Uint8Array.from(randomBytes(size)),
);
const SECRET = 'Lions-Bears';
const films = () =>
  bytesOf.map(
    (bytes, i) =>
      new File([bytes], `${SECRET}-${i}.mp4`, { lastModified: 1000 + i }),
  );

describe('uploads on a real tus server', () => {
  let folder: string;
  let http: HttpServer;
  let requests: { method?: string; path: string; offset: number }[];
  /** What to do instead of taking a request. */
  let trouble: (method?: string) => number | 'drop' | undefined;
  const made: Uploads[] = [];

  beforeEach(async () => {
    localStorage.clear();
    requests = [];
    trouble = () => undefined;
    folder = await mkdtemp(join(tmpdir(), 'upload-'));
    await mkdir(join(folder, 'video'));
    const idIn = (url?: string) =>
      new URL(url ?? '', 'http://x').pathname.split('/').slice(-2).join('/');
    const tus = new Server({
      path: '/api/film/uploads',
      datastore: new FileStore({ directory: folder }),
      namingFunction: ({ url }) => idIn(url),
      getFileIdFromRequest: ({ url }) => idIn(url),
      generateUrl: ({ url }) => {
        const { pathname, search } = new URL(url);
        return pathname + search;
      },
    });
    http = createServer((request, response) => {
      const { method, url, headers } = request;
      if (method !== 'OPTIONS') {
        const offset = Number(headers['upload-offset'] ?? 0);
        requests.push({ method, path: idIn(url), offset });
        const wrong = trouble(method);
        if (typeof wrong === 'number') {
          response.writeHead(wrong, { 'access-control-allow-origin': '*' });
          return void response.end();
        }
        if (wrong === 'drop') {
          // Once some of it is stored
          const check = setInterval(() => {
            const size =
              statSync(join(folder, idIn(url)), { throwIfNoEntry: false })
                ?.size ?? 0;
            if (size > offset) request.socket.destroy();
          }, 1);
          request.on('close', () => clearInterval(check));
        }
      }
      void tus.handle(request, response);
    });
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  });
  afterEach(async () => {
    made.splice(0).forEach((uploads) => uploads.stop());
    http.closeAllConnections();
    await new Promise((resolve) => http.close(resolve));
    await rm(folder, { recursive: true });
  });

  /** A page of the app, which a reload would make again. */
  const openPage = () => {
    const uploads = createUploads({ retryMs: [50] });
    made.push(uploads);
    return uploads;
  };
  const anUpload = (changes: Partial<KeptUpload> = {}): KeptUpload => ({
    videoId: 'video',
    gameId: 'game',
    expiresAt: Date.now() + HOUR,
    files: films().map(({ size, lastModified }, i) => ({
      size,
      lastModified,
      link: `http://127.0.0.1:${(http.address() as AddressInfo).port}/api/film/uploads/video/part-${i + 1}.mp4?signature=x`,
    })),
    ...changes,
  });
  const arrival = (uploads: Uploads, kind = 'arrived') =>
    vi.waitFor(() => expect(uploads.get('video')?.kind).toBe(kind), 10_000);
  const stored = () =>
    Promise.all(
      [1, 2].map((n) => readFile(join(folder, `video/part-${n}.mp4`))),
    );
  const expectAll = async () => {
    const parts = await stored();
    expect(parts.map((part, i) => part.equals(bytesOf[i]))).toEqual([
      true,
      true,
    ]);
  };
  const sent = () => requests.filter(({ method }) => method === 'PATCH');
  const created = () => requests.filter(({ method }) => method === 'POST');

  it('sends the files one after the other, and then has arrived', async () => {
    const uploads = openPage();
    const onArrived = vi.fn();
    const seen: number[] = [];
    uploads.subscribe('video', () => {
      const state = uploads.get('video');
      if (state && 'sent' in state) seen.push(state.sent);
    });

    uploads.start('user', anUpload(), films(), onArrived);
    expect(uploads.get('video')).toEqual({
      kind: 'sending',
      sent: 0,
      total: 50_000_000,
    });
    await arrival(uploads);

    await expectAll();
    expect(sent().map(({ path }) => path)).toEqual([
      'video/part-1.mp4',
      'video/part-2.mp4',
    ]);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(onArrived).toHaveBeenCalledTimes(1);
    expect(uploads.kept('user', 'game')).toEqual([]);
  });

  it('goes on after a lost connection, with what is missing', async () => {
    let drops = 1;
    trouble = (method) =>
      method === 'PATCH' && drops-- > 0 ? 'drop' : undefined;
    const uploads = openPage();
    const kinds = new Set<string | undefined>();
    uploads.subscribe('video', () => kinds.add(uploads.get('video')?.kind));

    uploads.start('user', anUpload(), films(), vi.fn());
    await arrival(uploads);

    await expectAll();
    expect(kinds).toContain('waiting');
    expect(created()).toHaveLength(2);
    expect(sent()[1]).toMatchObject({ path: 'video/part-1.mp4' });
    expect(sent()[1].offset).toBeGreaterThan(0);
  });

  it('never begins a file anew because the server has trouble', async () => {
    let drops = 1;
    let failures = 2;
    trouble = (method) => {
      if (method === 'PATCH' && drops-- > 0) return 'drop';
      if (method === 'HEAD' && drops < 0 && failures-- > 0) return 500;
      return undefined;
    };
    const uploads = openPage();
    uploads.start('user', anUpload(), films(), vi.fn());
    await arrival(uploads);

    await expectAll();
    expect(failures).toBeLessThan(1);
    expect(created()).toHaveLength(2);
  });

  it('goes on after the page was closed, when it gets the same files', async () => {
    trouble = (method) => (method === 'PATCH' ? 'drop' : undefined);
    const first = openPage();
    first.start('user', anUpload(), films(), vi.fn());
    await arrival(first, 'waiting');
    first.stop();
    trouble = () => undefined;
    requests = [];

    const second = openPage();
    expect(second.get('video')).toBeNull();
    expect(second.kept('user', 'game')).toHaveLength(1);
    const onArrived = vi.fn();
    // In any order
    expect(second.resume('user', 'video', films().reverse(), onArrived)).toBe(
      'resumed',
    );
    await arrival(second);

    await expectAll();
    expect(created()).toHaveLength(1);
    expect(sent()[0].offset).toBeGreaterThan(0);
    expect(onArrived).toHaveBeenCalledTimes(1);
  });

  it('refuses other files before it sends anything', async () => {
    const first = openPage();
    trouble = () => 500;
    first.start('user', anUpload(), films(), vi.fn());
    first.stop();
    requests = [];
    const [one, two] = films();
    const changed = (bytes: Uint8Array<ArrayBuffer>, lastModified: number) =>
      new File([bytes], two.name, { lastModified });

    const second = openPage();
    for (const files of [
      [one],
      [one, two, two],
      [one, one],
      [one, changed(bytesOf[1].subarray(1), 1001)],
      [one, changed(bytesOf[1], 5)],
    ]) {
      expect(second.resume('user', 'video', files, vi.fn())).toBe(
        'other-files',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(requests).toEqual([]);
    expect(second.get('video')).toBeNull();
  });

  it.each([
    [403, 'expired'],
    [404, 'refused'],
  ])('says so when the server answers %i for good', async (status, reason) => {
    trouble = () => status;
    const uploads = openPage();
    uploads.start('user', anUpload(), films(), vi.fn());
    await arrival(uploads, 'failed');

    expect(uploads.get('video')).toEqual({ kind: 'failed', reason });
    expect(uploads.kept('user', 'game')).toEqual([]);
  });

  it('keeps what it needs on the device, without the name of a file', () => {
    const uploads = openPage();
    uploads.start('user', anUpload(), films(), vi.fn());

    expect(uploads.kept('user', 'game')).toEqual([
      expect.objectContaining({ videoId: 'video', gameId: 'game' }),
    ]);
    expect(JSON.stringify({ ...localStorage })).not.toContain(SECRET);
    expect(uploads.kept('someone else', 'game')).toEqual([]);
    expect(uploads.kept('user', 'another game')).toEqual([]);
    expect(uploads.resume('someone else', 'video', films(), vi.fn())).toBe(
      'other-files',
    );
  });

  it('forgets an upload, and stops it', async () => {
    trouble = (method) => (method === 'PATCH' ? 'drop' : undefined);
    const uploads = openPage();
    uploads.start('user', anUpload(), films(), vi.fn());
    await arrival(uploads, 'waiting');

    uploads.forget('user', 'video');

    expect(uploads.get('video')).toBeNull();
    expect(uploads.kept('user', 'game')).toEqual([]);
    requests = [];
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(requests).toEqual([]);
  });
});
