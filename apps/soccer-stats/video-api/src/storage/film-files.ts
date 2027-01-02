import {
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  statfs,
} from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { Injectable, OnModuleInit } from '@nestjs/common';

import { isUuid } from '../entities/is-uuid';

export const FILM_EXTENSIONS = ['mp4', 'mov', 'mkv'];

const PART = new RegExp(`^part-[1-9]\\d*\\.(${FILM_EXTENSIONS.join('|')})$`);
// The names that the worker allows for its steps and their files
const RESULT = /^[a-z][a-z0-9_]*\/(question\/|pictures\/)?([\w-][\w.-]*)$/;
const STEP = /^[a-z][a-z0-9_]*$/;
/** The worker's own notes. An error text can quote a game's settings. */
const NOTES = ['done.json', 'error.txt', 'question.json', 'made.json'];

export const isVideoId = isUuid;

/**
 * The film folder, which the video worker also uses:
 *
 *     _uploads/<videoId>/part-<n>.<ext>            not complete yet
 *     <videoId>/part-<n>.<ext>                     a source
 *     <videoId>/artifacts/<step>/<file>            a result
 *     <videoId>/artifacts/<step>/question/<file>   a picture for a question
 *     <videoId>/artifacts/<step>/pictures/<file>   a picture of the result
 */
@Injectable()
export class FilmFiles implements OnModuleInit {
  /** On the same disk as the sources, so that moving a file is a rename. */
  readonly uploads: string;

  private readonly folder: string;

  constructor(folder: string) {
    this.folder = resolve(folder);
    this.uploads = join(this.folder, '_uploads');
  }

  async onModuleInit(): Promise<void> {
    const firstMade = await mkdir(this.uploads, { recursive: true });
    if (!firstMade) return;
    // A new folder is safe once the one that lists it is
    let folder = this.uploads;
    do {
      folder = dirname(folder);
      await syncFolder(folder);
    } while (folder !== dirname(firstMade));
  }

  async freeBytes(): Promise<number> {
    const { bavail, bsize } = await statfs(this.folder);
    return bavail * bsize;
  }

  /** The file for "part-<n>.<ext>", or "<step>/<file>" with "question/" or "pictures/". */
  async find(videoId: string, path: string): Promise<string | null> {
    const place = placeOf(path);
    if (!isVideoId(videoId) || !place) return null;
    try {
      const file = join(await realpath(this.folder), videoId, place);
      // Neither this API nor the worker makes links, so one may lead anywhere
      const isItself = (await realpath(file)) === file;
      return isItself && (await stat(file)).isFile() ? file : null;
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  /** The names of a step's results, in order. They may be asked for as "<step>/<name>". */
  async list(videoId: string, step: string): Promise<string[]> {
    if (!isVideoId(videoId) || !STEP.test(step)) return [];
    try {
      const folder = join(this.folder, videoId, 'artifacts', step);
      const found = await readdir(folder, { withFileTypes: true });
      return found
        .filter((one) => one.isFile() && placeOf(`${step}/${one.name}`))
        .map(({ name }) => name)
        .sort();
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
  }

  /** The size of a complete source, or null if there is none. */
  storedSize(videoId: string, key: string): Promise<number | null> {
    return sizeOf(join(this.folder, videoId, key));
  }

  /** How much of a source has arrived. */
  async receivedSize(videoId: string, key: string): Promise<number> {
    return (
      (await this.storedSize(videoId, key)) ??
      (await sizeOf(join(this.uploads, videoId, key))) ??
      0
    );
  }

  /**
   * Waits until what has arrived of a source is on the disk. That can take a
   * while for film. Does nothing if nothing has arrived.
   */
  async sync(videoId: string, key: string): Promise<void> {
    const isStored = (await this.storedSize(videoId, key)) !== null;
    const file = join(isStored ? this.folder : this.uploads, videoId, key);
    try {
      await syncFile(file);
    } catch (error) {
      if (isMissing(error)) return;
      throw error;
    }
  }

  /**
   * Makes a complete upload a source, and returns once a power cut can't undo
   * that. All of it again if it already is one: a crash may have come between.
   */
  async store(videoId: string, key: string): Promise<void> {
    const folder = this.folderOf(videoId);
    await this.sync(videoId, key);
    if ((await this.storedSize(videoId, key)) === null) {
      await mkdir(folder, { recursive: true });
      await rename(join(this.uploads, videoId, key), join(folder, key));
    }
    await syncFolder(folder);
    await syncFolder(this.folder);
  }

  /** Gives up a source that is not whole, so that it can be sent again. */
  async discard(videoId: string, key: string): Promise<void> {
    await rm(join(this.folderOf(videoId), key), { force: true });
  }

  async removeUploads(videoId: string): Promise<void> {
    await rm(this.folderOf(videoId, this.uploads), REMOVE_ALL);
  }

  /** Everything there is of a video. */
  async remove(videoId: string): Promise<void> {
    await rm(this.folderOf(videoId), REMOVE_ALL);
    await this.removeUploads(videoId);
  }

  /** Checked here, for whole folders are removed. */
  private folderOf(videoId: string, parent = this.folder): string {
    if (!isVideoId(videoId)) throw new Error('This is not the id of a video');
    return join(parent, videoId);
  }
}

const REMOVE_ALL = { recursive: true, force: true };

/** Where a path of a link is in the video's folder. */
function placeOf(path: string): string | null {
  if (PART.test(path)) return path;
  const name = RESULT.exec(path)?.[2];
  return name && !NOTES.includes(name) ? join('artifacts', path) : null;
}

async function syncFile(file: string): Promise<void> {
  const handle = await open(file, 'r');
  try {
    await handle.sync();
  } catch (error) {
    // The bytes may be lost, and a second try could still report success
    await rm(file, { force: true });
    throw error;
  } finally {
    await handle.close();
  }
}

/** Waits until a folder's list of names is on the disk. */
async function syncFolder(folder: string): Promise<void> {
  const handle = await open(folder, 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function sizeOf(file: string): Promise<number | null> {
  try {
    return (await stat(file)).size;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

const isMissing = (error: unknown) =>
  ['ENOENT', 'ENOTDIR'].includes(String((error as { code?: string }).code));
