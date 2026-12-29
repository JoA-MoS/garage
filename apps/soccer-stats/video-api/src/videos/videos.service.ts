import { Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { AccessError } from '../access/access-error';
import { FilmAccess, FilmContext } from '../access/film-access.service';
import { StatsClient } from '../access/stats-client';
import { Run, RunState, StepRun, Video, VideoState } from '../entities';
import type { VideoFile } from '../entities';
import { linkTo } from '../media/signed-links';
import { FILM_EXTENSIONS, FilmFiles, isVideoId } from '../storage/film-files';

import { SettingsService } from './settings.service';
import { uploadId, UploadLocks } from './upload-locks';
import { VideoError } from './video-error';
import type { NewVideoFile } from './video.types';

const UPLOAD_LINK_MS = 24 * 3_600_000;

const UNFINISHED = [RunState.QUEUED, RunState.RUNNING, RunState.NEEDS_INPUT];

@Injectable()
export class VideosService {
  private readonly logger = new Logger(VideosService.name);

  /** By upload, while it is being finished. */
  private readonly finishing = new Map<string, Promise<boolean>>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly access: FilmAccess,
    private readonly stats: StatsClient,
    private readonly settings: SettingsService,
    private readonly files: FilmFiles,
    private readonly locks: UploadLocks,
  ) {}

  /**
   * The video, if the caller is on its team's staff.
   *
   * @throws FORBIDDEN also if there is no such video, so that nobody can find
   *   out which ones there are
   */
  async get(context: FilmContext, id: string): Promise<Video> {
    const video = isVideoId(id)
      ? await this.dataSource.manager.findOneBy(Video, { id })
      : null;
    if (!video) throw new AccessError('FORBIDDEN');
    await this.access.assertTeam(context, video.teamId);
    return video;
  }

  async create(
    context: FilmContext,
    gameId: string,
    teamId: string,
    files: NewVideoFile[],
  ): Promise<Video> {
    await this.access.assertTeam(context, teamId);
    assertFilm(files);

    // Asked before the transaction, which would else wait for the stats API
    const { authorization = '' } = context;
    const [{ userId }, game, numbers] = await Promise.all([
      this.access.viewer(context),
      this.stats.game(authorization, gameId),
      this.stats.shirtNumbers(authorization, teamId),
    ]);
    if (!game.teams.some((team) => team.teamId === teamId)) {
      throw new VideoError(
        'BAD_USER_INPUT',
        'This team does not play in that game',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      await this.assertSpace(manager, files);
      const video = await manager.save(Video, {
        gameId: game.id,
        teamId,
        ownerId: userId,
        files: files.map(({ size, extension }, i) => ({
          key: `part-${i + 1}.${extension}`,
          size,
          uploaded: false,
        })),
        state: VideoState.UPLOADING,
      });
      const document = this.settings.create(video, game, numbers);
      await this.settings.save(video.id, document, manager);
      return video;
    });
  }

  /** For each file, in order. */
  uploadLinks(video: Video): string[] {
    return video.files.map(({ key }) =>
      linkTo('upload', video.id, key, uploadsEndAt(video)),
    );
  }

  async delete(context: FilmContext, id: string): Promise<void> {
    const video = await this.get(context, id);
    const isRemoved = await this.locks.hold(uploadsOf(video), () =>
      this.remove(id, async (manager) => !(await isInUse(manager, id))),
    );
    if (!isRemoved) {
      throw new VideoError(
        'VIDEO_IN_USE',
        'This video is being processed. Cancel that first, or try again in a minute.',
      );
    }
  }

  /** What `createVideo` was told about a file. */
  async declaredFile(
    videoId: string,
    key: string,
  ): Promise<VideoFile | undefined> {
    const video = await this.dataSource.manager.findOneBy(Video, {
      id: videoId,
    });
    return video?.files.find((file) => file.key === key);
  }

  /**
   * Takes a file that has arrived completely; with the last one, the video is
   * ready. May be called again for the same file.
   *
   * @returns false if the file is not kept: the video has been deleted, or the
   *   file turned out not to be whole
   */
  finishFile(videoId: string, key: string): Promise<boolean> {
    // The upload and the periodic check may both see that a file is complete
    const id = uploadId(videoId, key);
    const finishing =
      this.finishing.get(id) ??
      this.takeFile(videoId, key).finally(() => this.finishing.delete(id));
    this.finishing.set(id, finishing);
    return finishing;
  }

  private async takeFile(videoId: string, key: string): Promise<boolean> {
    const declared = await this.declaredFile(videoId, key);
    if (
      declared?.uploaded &&
      (await this.files.storedSize(videoId, key)) === declared.size
    ) {
      return true;
    }

    // Long for film, so before the video is locked. `store` syncs once more,
    // which then has nothing left to write.
    await this.files.sync(videoId, key);

    return this.dataSource.transaction(async (manager) => {
      // Locked, so that of two files that finish together, one is the last
      const video = await lockVideo(manager, videoId);
      if (!video) return false;
      if (video.state === VideoState.READY) {
        return (await this.files.storedSize(videoId, key)) === declared?.size;
      }

      await this.files.store(videoId, key);
      const files = await this.checkFiles(video, key);
      const isReady = files.every(({ uploaded }) => uploaded);
      if (isReady) await this.files.removeUploads(videoId);
      await manager.update(Video, videoId, {
        files,
        state: isReady ? VideoState.READY : VideoState.UPLOADING,
      });
      return files.some((file) => file.key === key && file.uploaded);
    });
  }

  /**
   * The video's files with `newKey`, each one uploaded only if it is there and
   * whole. A deletion that a crash cut short removes files and leaves the row.
   */
  private async checkFiles(video: Video, newKey: string): Promise<VideoFile[]> {
    const files: VideoFile[] = [];
    for (const file of video.files) {
      const isExpected = file.uploaded || file.key === newKey;
      const uploaded =
        isExpected &&
        (await this.files.storedSize(video.id, file.key)) === file.size;
      if (isExpected && !uploaded) {
        await this.files.discard(video.id, file.key);
        this.logger.error(
          `A file of video ${video.id} is missing or not whole, and must be sent again`,
        );
      }
      files.push({ ...file, uploaded });
    }
    return files;
  }

  /**
   * Removes videos whose upload links have expired before all files arrived,
   * for nobody can complete them. First finishes files that a crash or an
   * outage kept from being finished: their client believes that they are.
   */
  async cleanUp(now = new Date()): Promise<void> {
    const videos = await this.dataSource.manager.findBy(Video, {
      state: VideoState.UPLOADING,
    });
    for (const video of videos) {
      try {
        await this.finishArrived(video);
        if (uploadsEndAt(video) <= now) await this.removeExpired(video);
      } catch (error) {
        const { code, name } = error as Error & { code?: string };
        this.logger.error(
          `Could not check the upload of video ${video.id}: ${code ?? name}`,
        );
      }
    }
  }

  private async finishArrived({ id, files }: Video): Promise<void> {
    for (const { key, size } of files) {
      if ((await this.files.receivedSize(id, key)) === size) {
        await this.finishFile(id, key);
      }
    }
  }

  private async removeExpired(video: Video): Promise<void> {
    await this.locks.hold(uploadsOf(video), async () => {
      // Again, now that nothing more can arrive: the last byte may have come
      // while this waited, and its file is finished only after its lock
      await this.finishArrived(video);
      await this.remove(
        video.id,
        async (_manager, { state }) => state !== VideoState.READY,
      );
    });
  }

  /**
   * To be called while the video's uploads are locked.
   *
   * @returns false if `mayRemove` said no
   */
  private remove(
    id: string,
    mayRemove: (manager: EntityManager, video: Video) => Promise<boolean>,
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      // Locked, so that no run can begin and no file can finish meanwhile
      const video = await lockVideo(manager, id);
      if (!video) return true;
      if (!(await mayRemove(manager, video))) return false;

      // Files first: without its row, nothing would find what is left
      await this.files.remove(id);
      await manager.delete(Video, id);
      return true;
    });
  }

  /** The pipeline's results need about as much space as the film itself. */
  private async assertSpace(
    manager: EntityManager,
    files: NewVideoFile[],
  ): Promise<void> {
    // One at a time, or the same space could be promised to two videos
    await manager.query(
      `SELECT pg_advisory_xact_lock(hashtext('film disk space'))`,
    );
    const uploading = await manager.findBy(Video, {
      state: VideoState.UPLOADING,
    });
    let promised = 0;
    for (const video of uploading) {
      for (const { key, size } of video.files) {
        promised += size - (await this.files.receivedSize(video.id, key));
      }
    }

    const needed = 2 * files.reduce((sum, { size }) => sum + size, 0);
    if ((await this.files.freeBytes()) - promised < needed) {
      throw new VideoError(
        'NOT_ENOUGH_SPACE',
        'There is not enough free disk space for this video',
      );
    }
  }
}

/** When its links expire. From the video itself, so that both always agree. */
const uploadsEndAt = ({ createdAt }: Video): Date =>
  new Date(createdAt.getTime() + UPLOAD_LINK_MS);

const uploadsOf = ({ id, files }: Video): string[] =>
  files.map(({ key }) => uploadId(id, key));

const lockVideo = (manager: EntityManager, id: string) =>
  manager.findOne(Video, {
    where: { id },
    lock: { mode: 'pessimistic_write' },
  });

/** Also true for a moment after a cancel, while a worker may still write. */
const isInUse = (manager: EntityManager, videoId: string): Promise<boolean> =>
  manager
    .createQueryBuilder(Run, 'run')
    .leftJoin(StepRun, 'step', 'step.runId = run.id')
    .where('run.videoId = :videoId', { videoId })
    .andWhere(
      '(run.state IN (:...unfinished) OR (step.lease IS NOT NULL AND step.leaseExpiresAt > now()))',
      { unfinished: UNFINISHED },
    )
    .getExists();

function assertFilm(files: NewVideoFile[]): void {
  const isFilm = ({ size, extension }: NewVideoFile) =>
    FILM_EXTENSIONS.includes(extension) &&
    Number.isSafeInteger(size) &&
    size > 0;
  if (!files.length || !files.every(isFilm)) {
    throw new VideoError(
      'BAD_USER_INPUT',
      `A video needs files that are not empty, each one ${FILM_EXTENSIONS.join(', ')}`,
    );
  }
}
