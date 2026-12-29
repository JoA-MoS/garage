import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, EntityNotFoundError } from 'typeorm';

import { StatsGame } from '../access/stats-client';
import { GameSettings, Video } from '../entities';

import { lockVideo } from './lock-video';
import {
  assertValidSettings,
  FixedSettings,
  GameSettingsDocument,
} from './settings-validation';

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
        // Stats allows any number, the pipeline reads two digits
        numbers: numbers.filter(
          (number) => Number.isInteger(number) && number >= 0 && number <= 99,
        ),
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
    });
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

/** The stored files, in playing order. */
function sourcesOf({ files }: Pick<Video, 'files'>): string[] {
  return files.map(({ key }) => key);
}
