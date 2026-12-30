import { Column, Entity, JoinColumn, ManyToOne, Unique } from 'typeorm';

import { BaseEntity } from './base.entity';
import { Video } from './video.entity';

/** What the coach has said about a video's game, as the pipeline reads it. */
@Entity('game_settings')
@Unique(['videoId'])
export class GameSettings extends BaseEntity {
  @Column('uuid')
  videoId: string;

  @ManyToOne(() => Video, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'videoId' })
  video?: Video;

  @Column('jsonb')
  document: Record<string, unknown>;

  @Column('int')
  schemaVersion: number;

  /** Goes up each time they are saved, to notice an edit of older ones. */
  @Column('int', { default: 1 })
  version: number;
}
