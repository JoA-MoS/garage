import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import fsPromises, { mkdir, symlink, writeFile } from 'node:fs/promises';
import { get, IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { gzipSync } from 'node:zlib';

import { linkTo, mediaLink } from '../src/media/signed-links';

import { diskError } from './support/disk';
import {
  sha256,
  someBytes,
  startVideoApi,
  TUS,
  VideoApi,
} from './support/video-api';

const HOUR = 3_600_000;

describe('media', () => {
  const film = someBytes(1000);
  let api: VideoApi;
  let videoId: string;
  let step: string;

  beforeAll(async () => {
    api = await startVideoApi();
    const { video, uploadUrls } = await api.create(film);
    videoId = video.id;
    await api.upload(uploadUrls[0], film);
    step = join(api.filmData, videoId, 'artifacts/field');
    await mkdir(join(step, 'question'), { recursive: true });
    await writeFile(join(step, 'check.jpg'), 'check');
    await writeFile(join(step, 'question/panorama.jpg'), 'panorama');
    for (const name of ['done.json', 'error.txt', '.hidden']) {
      await writeFile(join(step, name), 'secret');
    }
    await writeFile(join(step, 'question/question.json'), 'secret');
    await mkdir(join(step, 'pictures'));
    await writeFile(join(step, 'pictures/1.jpg'), 'drawn');
  }, 120_000);
  afterAll(() => api?.stop());

  const read = (link: string, headers: Record<string, string> = {}) =>
    fetch(api.url + link, { headers });

  /** As it is written: `fetch` resolves dots before it asks. */
  const readExactly = async (link: string) => {
    const { port } = new URL(api.url);
    const answer = await new Promise<IncomingMessage>((resolve, reject) =>
      get({ host: '127.0.0.1', port, path: link }, resolve).on('error', reject),
    );
    return {
      status: answer.statusCode,
      body: (await buffer(answer)).toString('latin1'),
    };
  };

  it('serves what the upload and the worker stored', async () => {
    const answer = await read(mediaLink(videoId, 'part-1.mp4'));

    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('video/mp4');
    expect(answer.headers.get('cache-control')).toBe('private, no-cache');
    expect(answer.headers.get('access-control-allow-origin')).toBeNull();
    expect(sha256(Buffer.from(await answer.arrayBuffer()))).toBe(sha256(film));
    for (const [path, content] of [
      ['field/check.jpg', 'check'],
      ['field/question/panorama.jpg', 'panorama'],
      ['field/pictures/1.jpg', 'drawn'],
    ]) {
      expect(await (await read(mediaLink(videoId, path))).text()).toBe(content);
    }
  });

  it('serves compressed tracking as the JSON that it holds', async () => {
    const window = { made: 'abc', index: 0, frames: [] };
    await writeFile(
      join(step, 'window-0000.json.gz'),
      gzipSync(JSON.stringify(window)),
    );

    const answer = await read(mediaLink(videoId, 'field/window-0000.json.gz'));

    expect(answer.headers.get('content-type')).toMatch('application/json');
    expect(answer.headers.get('content-encoding')).toBe('gzip');
    expect(await answer.json()).toEqual(window);
  });

  it('serves a byte range', async () => {
    const link = mediaLink(videoId, 'part-1.mp4');

    const answer = await read(link, { range: 'bytes=100-199' });

    expect(answer.status).toBe(206);
    expect(answer.headers.get('content-range')).toBe('bytes 100-199/1000');
    expect(answer.headers.get('cache-control')).toBe('private, no-cache');
    const bytes = Buffer.from(await answer.arrayBuffer());
    expect(bytes.equals(film.subarray(100, 200))).toBe(true);

    const beyond = await read(link, { range: 'bytes=1000-' });
    expect(beyond.status).toBe(416);
    expect(beyond.headers.get('content-range')).toBe('bytes */1000');
  });

  it.each([
    [
      'finding',
      () =>
        jest.spyOn(fsPromises, 'realpath').mockRejectedValue(diskError('EIO')),
    ],
    [
      'reading',
      () =>
        jest.spyOn(fs, 'createReadStream').mockImplementation(
          () =>
            new Readable({
              read() {
                this.destroy(diskError('EIO'));
              },
            }) as fs.ReadStream,
        ),
    ],
  ])('logs only the code when %s a file fails', async (_name, breakDisk) => {
    let logged = '';
    jest.spyOn(process.stderr, 'write').mockImplementation((text) => {
      logged += text;
      return true;
    });
    breakDisk();

    const answer = await read(mediaLink(videoId, 'field/check.jpg'));
    const body = await answer.text();
    jest.restoreAllMocks();

    expect(answer.status).toBe(500);
    expect(body).not.toContain('path');
    expect(logged).toContain('EIO');
    for (const secret of ['a message', 'signature', 'check.jpg', videoId]) {
      expect(logged).not.toContain(secret);
    }
  });

  it('gives links for at least four hours', async () => {
    const link = mediaLink(videoId, 'part-1.mp4');
    const expires = Number(/expires=(\d+)/.exec(link)?.[1]);

    // To the full hour after that, so that the link stays the same for a while
    const left = expires - Date.now();
    expect(left).toBeGreaterThan(4 * HOUR - 5000);
    expect(left).toBeLessThanOrEqual(5 * HOUR);
    const old = linkTo('media', videoId, 'part-1.mp4', new Date(Date.now()));
    expect((await read(old)).status).toBe(403);
  });

  it('refuses a link that was changed', async () => {
    const link = mediaLink(videoId, 'field/check.jpg');

    for (const changed of [
      link.split('?')[0],
      link.replace('check.jpg', 'question/panorama.jpg'),
      link.replace(videoId, randomUUID()),
      link.replace(/expires=(\d)/, 'expires=9$1'),
    ]) {
      expect((await read(changed)).status).toBe(403);
    }
  });

  it('a media link cannot upload, and an upload link cannot read', async () => {
    const bytes = someBytes(10);
    const { video, uploadUrls } = await api.create(bytes);
    const asUpload = mediaLink(video.id, 'part-1.mp4').replace(
      '/media/',
      '/uploads/',
    );

    expect((await api.post(asUpload, 10)).status).toBe(403);
    const posted = await fetch(api.url + mediaLink(video.id, 'part-1.mp4'), {
      method: 'POST',
      headers: { ...TUS, 'upload-length': '10' },
    });
    expect(posted.status).toBe(404);

    await api.upload(uploadUrls[0], bytes);
    const asMedia = uploadUrls[0].replace('/uploads/', '/media/');
    expect((await read(asMedia)).status).toBe(403);
  });

  it('refuses .., encoded .., dot files and done.json', async () => {
    await writeFile(join(api.filmData, 'outside.jpg'), 'secret');
    await symlink(join(api.filmData, 'outside.jpg'), join(step, 'link.jpg'));

    // Signed, so that only the path can be what is wrong
    for (const path of [
      '../outside.jpg',
      'field/../../../outside.jpg',
      'field/../part-1.mp4',
      'field/.hidden',
      'field/done.json',
      'field/error.txt',
      'field/question/question.json',
      'field/question',
      'field/link.jpg',
      'field/missing.jpg',
      'artifacts/field/check.jpg',
    ]) {
      const link = mediaLink(videoId, path);
      for (const written of [
        link,
        link.replace(/\.\.\//g, '%2e%2e/'),
        link.replace(/\.\.\//g, '..%2f'),
      ]) {
        const { status, body } = await readExactly(written);
        expect([path, status]).toEqual([path, 404]);
        expect(body).not.toContain('secret');
      }
    }
    expect((await readExactly('/api/film/media/..%2f/x')).status).toBe(403);
  });
});
