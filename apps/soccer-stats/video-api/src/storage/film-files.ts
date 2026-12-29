import { mkdir, realpath, rename, rm, stat, statfs } from 'node:fs/promises';
import { join } from 'node:path';

import { Injectable, OnModuleInit } from '@nestjs/common';

export const FILM_EXTENSIONS = ['mp4', 'mov', 'mkv'];

const VIDEO_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const PART = new RegExp(`^part-[1-9]\\d*\\.(${FILM_EXTENSIONS.join('|')})$`);
// The names that the worker allows for its steps and their files
const RESULT = /^[a-z][a-z0-9_]*\/(question\/)?([\w-][\w.-]*)$/;
/** The worker's own notes. An error text can quote a game's settings. */
const NOTES = ['done.json', 'error.txt', 'question.json'];

export const isVideoId = (id: string): boolean => VIDEO_ID.test(id);

/**
 * The film folder, which the video worker also uses:
 *
 *     _uploads/<videoId>/part-<n>.<ext>            not complete yet
 *     <videoId>/part-<n>.<ext>                     a source
 *     <videoId>/artifacts/<step>/<file>            a result
 *     <videoId>/artifacts/<step>/question/<file>   a picture for a question
 */
@Injectable()
export class FilmFiles implements OnModuleInit {
  /** On the same disk as the sources, so that moving a file is a rename. */
  readonly uploads: string;

  constructor(private readonly folder: string) {
    this.uploads = join(folder, '_uploads');
  }

  async onModuleInit(): Promise<void> {
    await mkdir(this.uploads, { recursive: true });
  }

  async freeBytes(): Promise<number> {
    const { bavail, bsize } = await statfs(this.folder);
    return bavail * bsize;
  }

  /** The file for "part-<n>.<ext>", "<step>/<file>" or "<step>/question/<file>". */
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

  /** Makes a complete upload a source. Does nothing if it already is one. */
  async store(videoId: string, key: string): Promise<void> {
    if ((await this.storedSize(videoId, key)) !== null) return;
    await mkdir(this.folderOf(videoId), { recursive: true });
    await rename(
      join(this.uploads, videoId, key),
      join(this.folder, videoId, key),
    );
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
