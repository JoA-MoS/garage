import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, EntityNotFoundError } from 'typeorm';

import { AccessError } from '../access/access-error';
import { StatsGame } from '../access/stats-client';
import { GameSettings, Video } from '../entities';

import { lockVideo } from './lock-video';
import {
  assertValidSettings,
  FixedSettings,
  GameSettingsDocument,
  TeamDocument,
} from './settings-validation';
import { VideoError } from './video-error';

@Injectable()
export class SettingsService {
  constructor(private readonly dataSource: DataSource) {}

  /** What a video's game starts with. `numbers` are our team's shirt numbers. */
  create(
    video: Pick<Video, 'id' | 'teamId' | 'files'>,
    game: StatsGame,
    numbers: number[],
  ): GameSettingsDocument {
    const nameOf = (isOurs: boolean) =>
      game.teams.find(({ teamId }) => (teamId === video.teamId) === isOurs)
        ?.name ?? '';

    return {
      schema_version: 1,
      game_id: video.id,
      sources: sourcesOf(video),
      players_on_field: game.playersPerTeam,
      us: {
        display_name: nameOf(true),
        numbers: readable(numbers),
      },
      them: { display_name: nameOf(false), numbers: [] },
    };
  }

  /**
   * Stores a video's settings, replacing any it had. Does not check who is
   * asking: the caller must have done that.
   *
   * @param manager of the caller's transaction, if it has one
   * @throws SettingsError
   */
  async save(
    videoId: string,
    document: unknown,
    manager?: EntityManager,
  ): Promise<GameSettings> {
    if (!manager) {
      return this.dataSource.transaction((own) =>
        this.save(videoId, document, own),
      );
    }
    // Locked, so that `change` never merges into settings that are being replaced
    const video = await lockVideo(manager, videoId);
    if (!video) throw new EntityNotFoundError(Video, { id: videoId });
    assertValidSettings(document, fixedSettings(video));

    const stored = await manager.findOneBy(GameSettings, { videoId });
    return manager.save(GameSettings, {
      ...stored,
      videoId,
      document,
      schemaVersion: document.schema_version ?? 1,
      version: (stored?.version ?? 0) + 1,
    });
  }

  /**
   * Stores a person's edit, unless the settings have changed since the version
   * that it is based on: that could undo an answer which a worker has saved.
   *
   * @throws SETTINGS_CHANGED, or SettingsError
   */
  replace(
    videoId: string,
    document: unknown,
    basedOn: number,
  ): Promise<GameSettings> {
    return this.dataSource.transaction(async (manager) => {
      if (!(await lockVideo(manager, videoId))) {
        throw new AccessError('FORBIDDEN');
      }
      const { version } = await manager.findOneByOrFail(GameSettings, {
        videoId,
      });
      if (version !== basedOn) {
        throw new VideoError(
          'SETTINGS_CHANGED',
          'The settings have changed meanwhile. Load them again first.',
        );
      }
      return this.save(videoId, document, manager);
    });
  }

  /**
   * Gives our team the shirt numbers it has now. It keeps those in the settings
   * if the roster has none: the coach may have typed them in.
   *
   * @returns the settings as they are then
   * @throws SettingsError
   */
  async refreshNumbers(
    videoId: string,
    numbers: number[],
    manager: EntityManager,
  ): Promise<Record<string, unknown>> {
    await lockVideo(manager, videoId);
    const { document } = await manager.findOneByOrFail(GameSettings, {
      videoId,
    });
    const us = document['us'] as TeamDocument;
    // Not saved for nothing, or a page that is open could no longer save
    const now = readable(numbers);
    const isSame = JSON.stringify(us.numbers) === JSON.stringify(now);
    if (isSame || !now.length) return document;
    const changes = { us: { ...us, numbers: now } };
    return (await this.change(videoId, changes, manager)).document;
  }

  /**
   * Replaces whole sections of a video's settings, and leaves the others as
   * they are now.
   *
   * @throws SettingsError
   */
  async change(
    videoId: string,
    changes: Record<string, unknown>,
    manager: EntityManager,
  ): Promise<GameSettings> {
    await lockVideo(manager, videoId);
    const { document } = await manager.findOneByOrFail(GameSettings, {
      videoId,
    });
    return this.save(videoId, { ...document, ...changes }, manager);
  }
}

/** What every version of a video's settings must say. */
export function fixedSettings(
  video: Pick<Video, 'id' | 'files'>,
): FixedSettings {
  return { game_id: video.id, sources: sourcesOf(video) };
}

/**
 * Stats allows any number, the pipeline reads two digits. In order, because
 * stats gives them in any.
 */
const readable = (numbers: number[]): number[] =>
  numbers
    .filter((number) => Number.isInteger(number) && number >= 0 && number <= 99)
    .sort((a, b) => a - b);

/** The stored files, in playing order. */
function sourcesOf({ files }: Pick<Video, 'files'>): string[] {
  return files.map(({ key }) => key);
}
