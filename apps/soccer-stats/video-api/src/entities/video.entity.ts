import { Column, Entity, Index } from 'typeorm';

import { BaseEntity } from './base.entity';

export enum VideoState {
  UPLOADING = 'UPLOADING',
  READY = 'READY',
}

export interface VideoFile {
  key: string;
  size: number;
  uploaded: boolean;
}

/** The film of one game. Its ids of games, teams and users are the stats API's. */
@Entity('videos')
export class Video extends BaseEntity {
  @Index()
  @Column('uuid')
  gameId: string;

  @Column('uuid')
  teamId: string;

  @Column('uuid')
  ownerId: string;

  @Column('jsonb')
  files: VideoFile[];

  @Column({ type: 'enum', enum: VideoState, enumName: 'video_state' })
  state: VideoState;
}
