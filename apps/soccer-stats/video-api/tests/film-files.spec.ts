import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { FilmFiles } from '../src/storage/film-files';

import { watchDisk } from './support/disk';

describe('FilmFiles.find', () => {
  const video = randomUUID();
  let base: string;
  let folder: string;
  let files: FilmFiles;

  const write = async (path: string) => {
    const file = join(folder, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, 'content');
    return file;
  };

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'film-files-'));
    // Not `base` itself, so that a way out of it leads to nothing of ours
    folder = join(base, 'data');
    files = new FilmFiles(folder);
  });
  afterEach(() => rm(base, { recursive: true }));

  it.each([
    ['part-1.mp4', 'part-1.mp4'],
    ['part-12.mkv', 'part-12.mkv'],
    // The folder that the worker's LocalStorage.for_game writes to
    ['panorama/panorama.jpg', 'artifacts/panorama/panorama.jpg'],
    ['field/question/check.jpg', 'artifacts/field/question/check.jpg'],
    ['field/pictures/1.jpg', 'artifacts/field/pictures/1.jpg'],
  ])('finds %s in %s', async (path, place) => {
    const file = await write(join(video, place));

    expect(await files.find(video, path)).toBe(file);
  });

  it.each([
    // Sources and results are asked for by their short names only
    ['artifacts/field/check.jpg', 'artifacts/field/check.jpg'],
    ['part-1.txt', 'part-1.txt'],
    ['part-0.mp4', 'part-0.mp4'],
    ['notes.txt', 'notes.txt'],
    ['run.lock', 'artifacts/run.lock'],
    // An error text can quote the settings
    ['field/done.json', 'artifacts/field/done.json'],
    ['field/error.txt', 'artifacts/field/error.txt'],
    ['field/question/question.json', 'artifacts/field/question/question.json'],
    ['field/pictures/made.json', 'artifacts/field/pictures/made.json'],
    ['field/.hidden', 'artifacts/field/.hidden'],
    ['.tmp/copy', 'artifacts/.tmp/copy'],
    ['field/other/check.jpg', 'artifacts/field/other/check.jpg'],
    ['field/question/a/b.jpg', 'artifacts/field/question/a/b.jpg'],
    ['field/../part-1.mp4', 'part-1.mp4'],
    ['../part-1.mp4', '../part-1.mp4'],
    ['field//check.jpg', 'artifacts/field/check.jpg'],
    ['/field/check.jpg', 'artifacts/field/check.jpg'],
    ['field\\check.jpg', 'artifacts/field\\check.jpg'],
    ['field/check.jpg\n', 'artifacts/field/check.jpg'],
  ])('refuses %j, though there is a file', async (path, place) => {
    await write(join(video, place));

    expect(await files.find(video, path)).toBeNull();
  });

  it('lists the files of a result in order, and nothing else', async () => {
    for (const name of [
      'window-0010.json.gz',
      'window-0002.json.gz',
      'replay.json',
      'done.json',
      'question/a.jpg',
      '.hidden',
    ]) {
      await write(join(video, 'artifacts/replay', name));
    }
    await symlink(
      join(folder, video, 'artifacts/replay/replay.json'),
      join(folder, video, 'artifacts/replay/window-0003.json.gz'),
    );

    expect(await files.list(video, 'replay')).toEqual([
      'replay.json',
      'window-0002.json.gz',
      'window-0010.json.gz',
    ]);
    expect(await files.list(video, 'field')).toEqual([]);
    expect(await files.list(video, '../artifacts/replay')).toEqual([]);
    expect(await files.list('not-an-id', 'replay')).toEqual([]);
  });

  it('finds no folder, and nothing that is not there', async () => {
    await write(join(video, 'artifacts/field/question/check.jpg'));

    expect(await files.find(video, 'field/question')).toBeNull();
    expect(await files.find(video, 'field/check.jpg')).toBeNull();
    expect(await files.find(video, 'field/question/check.jpg/x')).toBeNull();
    expect(await files.find(randomUUID(), 'part-1.mp4')).toBeNull();
  });

  it.each(['..', '_uploads', 'a-game', '', randomUUID().toUpperCase()])(
    'takes no folder "%s" for a video',
    async (id) => {
      await write(join(id, 'part-1.mp4'));

      expect(await files.find(id, 'part-1.mp4')).toBeNull();
      await expect(files.remove(id)).rejects.toThrow('not the id of a video');
    },
  );

  it('follows no link', async () => {
    const outside = await write('outside/secret.jpg');
    await write(join(video, 'artifacts/field/done.json'));
    const artifacts = join(folder, video, 'artifacts');
    await symlink(outside, join(artifacts, 'field/file.jpg'));
    await symlink(dirname(outside), join(artifacts, 'linked'));
    await symlink('done.json', join(artifacts, 'field/inside.jpg'));

    expect(await files.find(video, 'field/file.jpg')).toBeNull();
    expect(await files.find(video, 'linked/secret.jpg')).toBeNull();
    expect(await files.find(video, 'field/inside.jpg')).toBeNull();
  });

  it('works in a data folder that is itself reached by a link', async () => {
    const file = await write(join(video, 'part-1.mp4'));
    const link = join(base, 'link');
    await symlink(folder, link);

    expect(await new FilmFiles(link).find(video, 'part-1.mp4')).toBe(file);
  });
});

describe('FilmFiles.store', () => {
  const video = randomUUID();
  let base: string;
  let folder: string;
  let files: FilmFiles;

  const write = async (path: string) => {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), 'film');
  };

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'film-files-'));
    folder = join(base, 'new/data');
    files = new FilmFiles(folder);
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await rm(base, { recursive: true });
  });

  it('has film on the disk before it moves it, and then its place', async () => {
    await write(`_uploads/${video}/part-1.mp4`);
    const events = watchDisk(folder);

    await files.store(video, 'part-1.mp4');

    expect(events).toEqual([
      `sync _uploads/${video}/part-1.mp4`,
      `rename _uploads/${video}/part-1.mp4`,
      `sync ${video}`,
      'sync .',
    ]);
  });

  it('syncs what a crash left moved, and leaves an empty upload aside', async () => {
    await write(`${video}/part-1.mp4`);
    await mkdir(join(folder, '_uploads', video), { recursive: true });
    await writeFile(join(folder, '_uploads', video, 'part-1.mp4'), '');
    const events = watchDisk(folder);

    await files.store(video, 'part-1.mp4');

    expect(events).toEqual([
      `sync ${video}/part-1.mp4`,
      `sync ${video}`,
      'sync .',
    ]);
    expect(await files.storedSize(video, 'part-1.mp4')).toBe(4);
  });

  it('gives up film that could not be synced', async () => {
    await write(`_uploads/${video}/part-1.mp4`);
    watchDisk(folder, 'part-1.mp4');

    await expect(files.store(video, 'part-1.mp4')).rejects.toMatchObject({
      code: 'EIO',
    });

    // The system may report success for a second sync of lost bytes
    expect(await files.receivedSize(video, 'part-1.mp4')).toBe(0);
  });

  it('syncs the folders that it makes at the start', async () => {
    const events = watchDisk(base);

    await files.onModuleInit();
    expect(events).toEqual(['sync new/data', 'sync new', 'sync .']);

    await files.onModuleInit();
    expect(events).toHaveLength(3);
  });
});
