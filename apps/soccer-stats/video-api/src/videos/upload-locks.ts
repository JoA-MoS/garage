import { Injectable } from '@nestjs/common';
import { MemoryLocker } from '@tus/server';

/** What tus calls the upload of a part. Also its place in `_uploads`. */
export const uploadId = (videoId: string, key: string): string =>
  `${videoId}/${key}`;

/** Every request that touches an upload holds its lock. */
@Injectable()
export class UploadLocks {
  readonly locker = new MemoryLocker();

  /**
   * Ends the requests that are writing to these uploads, and lets others wait
   * until `work` is done.
   */
  async hold<T>(ids: string[], work: () => Promise<T>): Promise<T> {
    // One after another, so that two callers can't wait for each other
    const [id, ...others] = ids;
    if (id === undefined) return work();

    const lock = this.locker.newLock(id);
    await lock.lock(new AbortController().signal, () => undefined);
    try {
      return await this.hold(others, work);
    } finally {
      await lock.unlock();
    }
  }
}
