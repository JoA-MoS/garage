import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { StatsGame } from '../access/stats-client';
import { GameSettings, Video } from '../entities';

import {
  assertValidSettings,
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
   * @throws SettingsError
   */
  async save(
    videoId: string,
    document: unknown,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<GameSettings> {
    const video = await manager.findOneByOrFail(Video, { id: videoId });
    assertValidSettings(document, {
      game_id: video.id,
      sources: sourcesOf(video),
    });

    const stored = await manager.findOneBy(GameSettings, { videoId });
    return manager.save(GameSettings, {
      ...stored,
      videoId,
      document,
      schemaVersion: document.schema_version ?? 1,
    });
  }
}

/** The stored files, in playing order. */
function sourcesOf({ files }: Pick<Video, 'files'>): string[] {
  return files.map(({ key }) => key);
}
