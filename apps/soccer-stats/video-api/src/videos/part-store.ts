import { FileStore } from '@tus/file-store';
import { ERRORS, Upload } from '@tus/server';

import { VideoFile } from '../entities';
import { FilmFiles } from '../storage/film-files';

/** Keeps the uploads of parts, and knows those that are already a source. */
export class PartStore extends FileStore {
  constructor(
    private readonly files: FilmFiles,
    private readonly declared: (id: string) => Promise<VideoFile | undefined>,
  ) {
    super({ directory: files.uploads });
  }

  /**
   * Begins an upload, or begins it anew. Checked here, for this runs while the
   * upload is locked: nobody writes to it or deletes its video meanwhile.
   *
   * It can still be moved to its place in that time, because a file is finished
   * after its lock. Then this leaves an empty upload beside the source, which
   * is always preferred to it.
   */
  override async create(upload: Upload): Promise<Upload> {
    const present = await this.getUpload(upload.id).catch(ifMissing);
    if (present && present.offset === present.size) {
      throw { status_code: 409, body: 'This file is already uploaded\n' };
    }
    if (!(await this.declared(upload.id))) throw ERRORS.FILE_NOT_FOUND;

    // What the client says of the file, such as its name, is not kept
    upload.metadata = undefined;
    return super.create(upload);
  }

  /** A client that missed the last answer asks for an upload that is done. */
  override async getUpload(id: string): Promise<Upload> {
    const [videoId, key] = id.split('/');
    const size = await this.files.storedSize(videoId, key);
    return size === null
      ? super.getUpload(id)
      : new Upload({ id, size, offset: size });
  }
}

/** Any other failure may hide an upload, and beginning anew would empty it. */
function ifMissing(error: unknown): undefined {
  // tus also reports notes of its own that it can't read as FILE_NOT_FOUND
  if (error === ERRORS.FILE_NOT_FOUND) return;
  if (error === ERRORS.FILE_NO_LONGER_EXISTS) return;
  throw error;
}
