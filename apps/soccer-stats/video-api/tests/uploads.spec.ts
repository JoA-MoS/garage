import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs, {
  access,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { EntityManager } from 'typeorm';

import { Video, VideoState } from '../src/entities';
import { linkTo } from '../src/media/signed-links';
import { FilmFiles } from '../src/storage/film-files';
import { uploadId, UploadLocks } from '../src/videos/upload-locks';
import { VideosService } from '../src/videos/videos.service';

import { diskError, watchDisk } from './support/disk';
import {
  sha256,
  someBytes,
  startVideoApi,
  TUS,
  VideoApi,
} from './support/video-api';

const DAY = 24 * 3_600_000;

describe('uploads', () => {
  let api: VideoApi;

  beforeAll(async () => {
    api = await startVideoApi();
  }, 120_000);
  afterAll(() => api?.stop());
  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** What the API logs as an error from now on, instead of showing it. */
  const catchErrors = () => {
    const errors: string[] = [];
    jest
      .spyOn(process.stderr, 'write')
      .mockImplementation((text) => Boolean(errors.push(String(text))));
    return errors;
  };

  const fileOf = (path: string) => join(api.filmData, path);
  const exists = (path: string) =>
    access(fileOf(path)).then(
      () => true,
      () => false,
    );
  const find = (id: string) =>
    api.database.getRepository(Video).findOneBy({ id });
  const offsetOf = async (link: string) =>
    Number((await api.head(link)).headers.get('upload-offset'));

  /** Sends `sent` of the bytes and then stays silent. */
  async function startPatch(link: string, bytes: Buffer, sent: number) {
    const patch = request(api.url + link, {
      method: 'PATCH',
      headers: {
        ...TUS,
        'content-type': 'application/offset+octet-stream',
        'content-length': bytes.length,
        'upload-offset': 0,
      },
    });
    patch.on('error', () => undefined);
    patch.write(bytes.subarray(0, sent));
    const [staged] = link.replace('/api/film/uploads/', '').split('?');
    // Not with HEAD, which would end the upload that is in progress
    while ((await readFile(fileOf(`_uploads/${staged}`))).length < sent) {
      await delay(10);
    }
    return patch;
  }

  it('resumes an upload after a broken connection', async () => {
    const bytes = someBytes();
    const { video, uploadUrls } = await api.create(bytes);
    const created = await api.post(uploadUrls[0], bytes.length);
    expect(created.status).toBe(201);
    // An address on this server, whatever proxy the client came through
    const address = created.headers.get('location') ?? '';
    expect(address).toBe(uploadUrls[0]);

    const patch = await startPatch(address, bytes, 100_000);
    patch.destroy();

    const offset = await offsetOf(address);
    expect(offset).toBe(100_000);
    expect(await find(video.id)).toMatchObject({ state: 'UPLOADING' });
    const { status } = await api.patch(address, bytes.subarray(offset), offset);
    expect(status).toBe(204);
    expect(sha256(await readFile(fileOf(`${video.id}/part-1.mp4`)))).toBe(
      sha256(bytes),
    );
    expect(await find(video.id)).toMatchObject({ state: 'READY' });
  });

  it('two files become part-1 and part-2', async () => {
    const parts = [someBytes(10), someBytes(20)];
    const { video, uploadUrls } = await api.create(...parts);

    await api.upload(uploadUrls[1], parts[1]);
    expect(await find(video.id)).toMatchObject({
      state: 'UPLOADING',
      files: [{ uploaded: false }, { uploaded: true }],
    });
    await api.upload(uploadUrls[0], parts[0]);

    expect(await find(video.id)).toMatchObject({
      state: 'READY',
      files: [{ uploaded: true }, { uploaded: true }],
    });
    expect((await readdir(fileOf(video.id))).sort()).toEqual([
      'part-1.mp4',
      'part-2.mp4',
    ]);
    for (const [i, bytes] of parts.entries()) {
      const stored = await readFile(fileOf(`${video.id}/part-${i + 1}.mp4`));
      expect(stored.equals(bytes)).toBe(true);
    }
  });

  it('is ready when both parts finish at once', async () => {
    for (let round = 0; round < 10; round++) {
      const parts = [someBytes(10), someBytes(10)];
      const { video, uploadUrls } = await api.create(...parts);

      await Promise.all(
        parts.map((part, i) => api.upload(uploadUrls[i], part)),
      );

      expect(await find(video.id)).toMatchObject({
        state: 'READY',
        files: [{ uploaded: true }, { uploaded: true }],
      });
    }
  });

  it('takes pieces larger than any other request may be', async () => {
    const bytes = someBytes(3 * 1024 * 1024);
    const { video, uploadUrls } = await api.create(bytes);

    await api.upload(uploadUrls[0], bytes);

    expect(sha256(await readFile(fileOf(`${video.id}/part-1.mp4`)))).toBe(
      sha256(bytes),
    );
  });

  it('takes a whole file with the first request', async () => {
    const bytes = someBytes(50);
    const { video, uploadUrls } = await api.create(bytes);

    const { status } = await fetch(api.url + uploadUrls[0], {
      method: 'POST',
      headers: {
        ...TUS,
        'upload-length': '50',
        'content-type': 'application/offset+octet-stream',
      },
      body: new Uint8Array(bytes),
    });

    expect(status).toBe(201);
    expect(await find(video.id)).toMatchObject({ state: 'READY' });
  });

  it('refuses more bytes than declared', async () => {
    const { video, uploadUrls } = await api.create(someBytes(100));
    const [link] = uploadUrls;

    expect((await api.post(link, 101)).status).toBe(413);
    expect((await api.post(link, 99)).status).toBe(413);
    const unknown = await fetch(api.url + link, {
      method: 'POST',
      headers: { ...TUS, 'upload-defer-length': '1' },
    });
    expect(unknown.status).toBe(413);
    expect(await exists(`_uploads/${video.id}`)).toBe(false);

    await api.post(link, 100);
    expect((await api.patch(link, someBytes(101))).status).toBe(413);
    // Without saying how many there are
    const chunked = request(api.url + link, {
      method: 'PATCH',
      headers: {
        ...TUS,
        'content-type': 'application/offset+octet-stream',
        'upload-offset': 0,
      },
    });
    chunked.on('error', () => undefined);
    chunked.write(someBytes(60));
    chunked.end(someBytes(60));
    const [answer] = await once(chunked, 'response');
    answer.resume();
    expect(answer.statusCode).toBe(413);
    expect(await find(video.id)).toMatchObject({ state: 'UPLOADING' });
  });

  it("refuses a changed, expired or other video's signature", async () => {
    const bytes = someBytes(10);
    const { video, uploadUrls } = await api.create(bytes, bytes);
    const other = await api.create(bytes);
    const [link] = uploadUrls;
    const [address, query] = link.split('?');
    const later = Date.now() + 1000 * DAY;

    const links = [
      address,
      `${link.slice(0, -1)}${link.endsWith('A') ? 'B' : 'A'}`,
      link.replace(/expires=\d+/, `expires=${later}`),
      `${uploadUrls[1].split('?')[0]}?${query}`,
      `${other.uploadUrls[0].split('?')[0]}?${query}`,
      linkTo('upload', video.id, 'part-1.mp4', new Date(Date.now() - 1)),
    ];
    for (const bad of links) {
      expect((await api.post(bad, 10)).status).toBe(403);
      expect((await api.head(bad)).status).toBe(403);
      expect((await api.patch(bad, bytes)).status).toBe(403);
    }
    expect(await readdir(fileOf('_uploads'))).not.toContain(video.id);

    await api.post(link, 10);
    for (const bad of links) {
      expect((await api.patch(bad, bytes)).status).toBe(403);
    }
    expect(await offsetOf(link)).toBe(0);
  });

  it('an upload link can neither read nor remove', async () => {
    const bytes = someBytes(10);
    const { video, uploadUrls } = await api.create(bytes, bytes);
    await api.upload(uploadUrls[0], bytes);
    await api.post(uploadUrls[1], 10);

    for (const link of uploadUrls) {
      for (const method of ['GET', 'DELETE']) {
        const direct = await fetch(api.url + link, { method, headers: TUS });
        expect(direct.status).toBe(404);
        // tus takes the method from this header, if there is one
        const disguised = await api.post(link, 10, {
          'x-http-method-override': method,
        });
        expect(disguised.status).toBe(400);
        expect(await disguised.text()).not.toContain(bytes.toString());
      }
    }
    expect(await exists(`${video.id}/part-1.mp4`)).toBe(true);
    expect(await exists(`_uploads/${video.id}/part-2.mp4`)).toBe(true);
  });

  it('lets no other site use it', async () => {
    const { uploadUrls } = await api.create(someBytes(10));

    const answer = await api.post(uploadUrls[0], 10, {
      origin: 'https://other.example',
    });

    expect(answer.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('gives an upload as long as it needs', () => {
    // Node ends a request after five minutes, unless told not to
    expect(api.app.getHttpServer().requestTimeout).toBe(0);
  });

  it('never replaces a finished file', async () => {
    const bytes = someBytes(10);
    const { video, uploadUrls } = await api.create(bytes, bytes);
    await api.upload(uploadUrls[0], bytes);

    expect((await api.post(uploadUrls[0], 10)).status).toBe(409);
    // So that a client which missed the last answer sees that it is done
    expect(await offsetOf(uploadUrls[0])).toBe(10);
    const stored = await readFile(fileOf(`${video.id}/part-1.mp4`));
    expect(stored.equals(bytes)).toBe(true);
  });

  it('keeps what has arrived when the disk fails for a moment', async () => {
    const { video, uploadUrls } = await api.create(someBytes(10));
    await api.post(uploadUrls[0], 10);
    await api.patch(uploadUrls[0], someBytes(9));
    const staged = fileOf(`_uploads/${video.id}/part-1.mp4`);
    const errors = catchErrors();
    const real = fs.stat.bind(fs);
    const spy = jest
      .spyOn(fs, 'stat')
      .mockImplementation(((path: string) =>
        path === staged
          ? Promise.reject(diskError('EMFILE'))
          : real(path)) as typeof fs.stat);

    expect((await api.post(uploadUrls[0], 10)).status).toBe(500);
    spy.mockRestore();

    expect((await stat(staged)).size).toBe(9);
    expect(errors.join()).toContain('EMFILE');
  });

  it('begins anew when the notes about an upload are damaged', async () => {
    const bytes = someBytes(10);
    const { video, uploadUrls } = await api.create(bytes);
    await api.post(uploadUrls[0], 10);
    await writeFile(fileOf(`_uploads/${video.id}/part-1.mp4.json`), '{"si');

    await api.upload(uploadUrls[0], bytes);

    expect(await find(video.id)).toMatchObject({ state: 'READY' });
  });

  describe('being safe on the disk', () => {
    it('comes before being ready', async () => {
      const bytes = someBytes(10);
      const { video, uploadUrls } = await api.create(bytes);
      await api.post(uploadUrls[0], 10);
      const events = watchDisk(api.filmData);
      const update = jest.spyOn(EntityManager.prototype, 'update');
      update.mockImplementationOnce(async function (
        this: EntityManager,
        ...args
      ) {
        events.push('database');
        update.mockRestore();
        return this.update(...args);
      });

      expect((await api.patch(uploadUrls[0], bytes)).status).toBe(204);

      // The long sync comes first of all, when nothing is locked yet
      expect(events).toEqual([
        `sync _uploads/${video.id}/part-1.mp4`,
        `sync _uploads/${video.id}/part-1.mp4`,
        `rename _uploads/${video.id}/part-1.mp4`,
        `sync ${video.id}`,
        'sync .',
        'database',
      ]);
      expect(await find(video.id)).toMatchObject({ state: 'READY' });
    });

    it('is waited for once by two that finish the same file', async () => {
      const bytes = someBytes(10);
      const { video, uploadUrls } = await api.create(bytes);
      await api.post(uploadUrls[0], 10);
      await writeFile(fileOf(`_uploads/${video.id}/part-1.mp4`), bytes);
      const events = watchDisk(api.filmData);
      const videos = api.app.get(VideosService);

      const kept = await Promise.all([
        videos.finishFile(video.id, 'part-1.mp4'),
        videos.finishFile(video.id, 'part-1.mp4'),
      ]);

      expect(kept).toEqual([true, true]);
      expect(events).toHaveLength(5);
    });

    it('leaves a finished file alone when it is finished again', async () => {
      const bytes = someBytes(10);
      const { video, uploadUrls } = await api.create(bytes);
      await api.upload(uploadUrls[0], bytes);
      const events = watchDisk(api.filmData, 'part-1.mp4');

      const videos = api.app.get(VideosService);
      expect(await videos.finishFile(video.id, 'part-1.mp4')).toBe(true);

      expect(events).toEqual([]);
      expect(await exists(`${video.id}/part-1.mp4`)).toBe(true);
    });

    it('locks nothing in the database for the long sync', async () => {
      const bytes = someBytes(10);
      const { video, uploadUrls } = await api.create(bytes);
      await api.post(uploadUrls[0], 10);
      let isFree = false;
      const files = api.app.get(FilmFiles);
      const sync = files.sync.bind(files);
      jest.spyOn(files, 'sync').mockImplementationOnce(async (...args) => {
        const rows = await api.database.query(
          'SELECT id FROM videos WHERE id = $1 FOR UPDATE SKIP LOCKED',
          [video.id],
        );
        isFree = rows.length === 1;
        await sync(...args);
      });

      await api.patch(uploadUrls[0], bytes);

      expect(isFree).toBe(true);
    });

    it.each(['part-1.mp4', 'its folder'])(
      'fails with the sync of %s, and the video is not ready',
      async (what) => {
        const bytes = someBytes(10);
        const { video, uploadUrls } = await api.create(bytes);
        await api.post(uploadUrls[0], 10);
        const errors = catchErrors();
        watchDisk(api.filmData, what === 'its folder' ? video.id : what);

        expect((await api.patch(uploadUrls[0], bytes)).status).toBe(500);

        expect(await find(video.id)).toMatchObject({
          state: 'UPLOADING',
          files: [{ uploaded: false }],
        });
        expect(errors.join()).toContain('EIO');
        jest.restoreAllMocks();
        // The disk is well again
        if (what === 'part-1.mp4') {
          await api.app.get(VideosService).cleanUp();
          expect(await find(video.id)).toMatchObject({ state: 'UPLOADING' });
          await api.upload(uploadUrls[0], bytes);
        } else {
          await api.app.get(VideosService).cleanUp();
        }
        expect(await find(video.id)).toMatchObject({ state: 'READY' });
      },
    );
  });

  it.each(['missing', 'short'])(
    'is not ready while another file is %s, which can be sent again',
    async (fault) => {
      const bytes = someBytes(10);
      const { video, uploadUrls } = await api.create(bytes, bytes);
      await api.upload(uploadUrls[0], bytes);
      const first = fileOf(`${video.id}/part-1.mp4`);
      if (fault === 'missing') await rm(first);
      else await writeFile(first, bytes.subarray(0, 4));
      const errors = catchErrors();

      await api.upload(uploadUrls[1], bytes);

      expect(await find(video.id)).toMatchObject({
        state: 'UPLOADING',
        files: [{ uploaded: false }, { uploaded: true }],
      });
      expect(errors.join()).toContain(video.id);
      await api.upload(uploadUrls[0], bytes);
      expect(await find(video.id)).toMatchObject({ state: 'READY' });
      expect((await readFile(first)).equals(bytes)).toBe(true);
    },
  );

  it('begins an unfinished file anew', async () => {
    const bytes = someBytes(10);
    const { video, uploadUrls } = await api.create(bytes);
    await api.post(uploadUrls[0], 10);
    await api.patch(uploadUrls[0], someBytes(4));

    await api.upload(uploadUrls[0], bytes);

    const stored = await readFile(fileOf(`${video.id}/part-1.mp4`));
    expect(stored.equals(bytes)).toBe(true);
  });

  it('the original file name is nowhere in storage, the database or the logs', async () => {
    const name = 'Zed-at-the-park.mp4';
    const encoded = Buffer.from(name).toString('base64');
    let logged = '';
    const spies = [process.stdout, process.stderr].map((stream) =>
      jest.spyOn(stream, 'write').mockImplementation((text) => {
        logged += text;
        return true;
      }),
    );
    const bytes = someBytes(10);
    const { video, uploadUrls } = await api.create(bytes, bytes);
    const [link] = uploadUrls;

    const metadata = { 'upload-metadata': `filename ${encoded}` };
    expect((await api.post(link, 10, metadata)).status).toBe(201);
    const state = await api.head(link);
    const stored = await readFile(
      fileOf(`_uploads/${video.id}/part-1.mp4.json`),
      'utf8',
    );
    await api.patch(link, bytes);
    // Requests that fail are the likeliest to be logged
    await api.post(link, 11, metadata);
    await api.post(`${link}x`, 10, metadata);
    await api.post(link, 10, { 'upload-metadata': `${name} ,,` });
    spies.forEach((spy) => spy.mockRestore());

    const [{ rows }] = await api.database.query(
      `SELECT json_agg(v) AS rows FROM videos v`,
    );
    const everything = [
      stored,
      state.headers.get('upload-metadata'),
      ...(await readdir(api.filmData, { recursive: true })),
      JSON.stringify(rows),
      logged,
    ].join('\n');
    expect(everything).toContain(video.id);
    for (const secret of [name, encoded, 'Zed']) {
      expect(everything).not.toContain(secret);
    }
    // Nor may a log hold what opens a link
    expect(logged).not.toContain('signature');
  });

  describe('when its video is deleted', () => {
    const remove = (id: string) =>
      api.graphql(`mutation ($id: ID!) { deleteVideo(id: $id) }`, { id });

    it('ends an upload in progress', async () => {
      const bytes = someBytes();
      const { video, uploadUrls } = await api.create(bytes, bytes);
      await api.upload(uploadUrls[1], bytes);
      await api.post(uploadUrls[0], bytes.length);
      const patch = await startPatch(uploadUrls[0], bytes, 1000);
      const closed = once(patch, 'close');

      expect(await remove(video.id)).toEqual({ deleteVideo: true });

      // The client can't go on sending
      await closed;
      expect(await find(video.id)).toBeNull();
      expect(await exists(video.id)).toBe(false);
      expect(await exists(`_uploads/${video.id}`)).toBe(false);
      for (const link of uploadUrls) {
        expect((await api.head(link)).status).toBe(404);
        expect((await api.post(link, bytes.length)).status).toBe(404);
        expect((await api.patch(link, bytes)).status).toBe(404);
      }
      expect(await exists(`_uploads/${video.id}`)).toBe(false);
    });

    it('leaves nothing behind when an upload begins meanwhile', async () => {
      const { video, uploadUrls } = await api.create(someBytes(10));
      const locks = api.app.get(UploadLocks);
      const id = uploadId(video.id, 'part-1.mp4');

      // As the deletion does, with a request that comes in the middle of it
      const post = await locks.hold([id], async () => {
        const answer = api.post(uploadUrls[0], 10);
        while (!locks.locker.locks.get(id)?.waiters.size) await delay(10);
        await api.database.getRepository(Video).delete(video.id);
        return { answer };
      });

      expect((await post.answer).status).toBe(404);
      expect(await exists(`_uploads/${video.id}`)).toBe(false);
    });
  });

  describe('the periodic check', () => {
    const cleanUp = (now?: Date) => api.app.get(VideosService).cleanUp(now);
    const makeOlder = (id: string) =>
      api.database.query(
        `UPDATE videos SET "createdAt" = "createdAt" - interval '24 hours' WHERE id = $1`,
        [id],
      );

    it('an unfinished upload is removed after its link expires', async () => {
      const bytes = someBytes(10);
      const { video, uploadUrls } = await api.create(bytes, bytes);
      await api.upload(uploadUrls[0], bytes);
      await api.post(uploadUrls[1], 10);
      const expires = Number(/expires=(\d+)/.exec(uploadUrls[1])?.[1]);
      const created = (await find(video.id))?.createdAt.getTime();
      expect(expires).toBe(Number(created) + DAY);

      await cleanUp(new Date(expires - 1));
      expect(await find(video.id)).not.toBeNull();
      expect(await exists(`${video.id}/part-1.mp4`)).toBe(true);

      await cleanUp(new Date(expires));
      expect(await find(video.id)).toBeNull();
      expect(await exists(video.id)).toBe(false);
      expect(await exists(`_uploads/${video.id}`)).toBe(false);
    });

    it('keeps film whose last byte came while it waited to remove it', async () => {
      const bytes = someBytes(10);
      const { video, uploadUrls } = await api.create(bytes, bytes);
      await api.upload(uploadUrls[0], bytes);
      await api.post(uploadUrls[1], 10);
      const locks = api.app.get(UploadLocks);
      const id = uploadId(video.id, 'part-2.mp4');

      // As the last PATCH does, which finishes the file only after its lock
      const check = await locks.hold([id], async () => {
        const done = cleanUp(new Date(Date.now() + DAY));
        while (!locks.locker.locks.get(id)?.waiters.size) await delay(10);
        await writeFile(fileOf(`_uploads/${id}`), bytes);
        return { done };
      });
      await check.done;

      expect(await find(video.id)).toMatchObject({ state: 'READY' });
      const stored = await readFile(fileOf(`${video.id}/part-2.mp4`));
      expect(stored.equals(bytes)).toBe(true);
    });

    it('never touches a video that is ready, nor anything else', async () => {
      const bytes = someBytes(10);
      const { video, uploadUrls } = await api.create(bytes);
      await api.upload(uploadUrls[0], bytes);
      const others = ['another-game', randomUUID()];
      for (const other of others) {
        await mkdir(fileOf(other));
        await writeFile(fileOf(`${other}/film.txt`), 'film');
      }

      await cleanUp(new Date(Date.now() + 1000 * DAY));

      expect(await find(video.id)).toMatchObject({ state: VideoState.READY });
      expect(await exists(`${video.id}/part-1.mp4`)).toBe(true);
      for (const other of others) {
        expect(await exists(`${other}/film.txt`)).toBe(true);
      }
    });

    it('finishes what a crash left between the last byte and the database', async () => {
      const bytes = someBytes(10);
      const { video, uploadUrls } = await api.create(bytes, bytes);
      for (const part of [1, 2]) {
        await api.post(uploadUrls[part - 1], 10);
        // As the store does, without what follows
        await writeFile(fileOf(`_uploads/${video.id}/part-${part}.mp4`), bytes);
      }
      // The second one had been moved, too
      await mkdir(fileOf(video.id));
      await rename(
        fileOf(`_uploads/${video.id}/part-2.mp4`),
        fileOf(`${video.id}/part-2.mp4`),
      );

      await cleanUp();

      expect(await find(video.id)).toMatchObject({
        state: 'READY',
        files: [{ uploaded: true }, { uploaded: true }],
      });
      expect((await readdir(fileOf(video.id))).sort()).toEqual([
        'part-1.mp4',
        'part-2.mp4',
      ]);
      expect(await exists(`_uploads/${video.id}`)).toBe(false);
    });

    it('goes on after a video it can do nothing with', async () => {
      const [bad, good] = [
        await api.create(someBytes(10)),
        await api.create(someBytes(10)),
      ];
      for (const { video } of [bad, good]) await makeOlder(video.id);
      // Where a folder should be
      await writeFile(fileOf(`_uploads/${bad.video.id}`), '');
      await api.database.query(
        `UPDATE videos SET files = '"broken"' WHERE id = $1`,
        [bad.video.id],
      );
      const errors = catchErrors();

      await cleanUp();

      expect(await find(good.video.id)).toBeNull();
      expect(await find(bad.video.id)).not.toBeNull();
      expect(errors.join()).toContain(bad.video.id);
      await api.database.getRepository(Video).delete(bad.video.id);
    });

    it('runs when the API starts', async () => {
      const { video, uploadUrls } = await api.create(someBytes(10));
      await api.post(uploadUrls[0], 10);
      await makeOlder(video.id);

      await api.restart();

      expect(await find(video.id)).toBeNull();
      expect(await exists(`_uploads/${video.id}`)).toBe(false);
    });
  });
});
