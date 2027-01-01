import { EntityManager } from 'typeorm';

import { Video } from '../entities';

/**
 * Holds the video until the transaction ends. Whoever deletes a video or writes
 * its settings does this before anything else.
 */
export const lockVideo = (
  manager: EntityManager,
  id: string,
): Promise<Video | null> =>
  manager.findOne(Video, {
    where: { id },
    lock: { mode: 'pessimistic_write' },
  });
