import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { BaseEntity } from './base.entity';
import { Video } from './video.entity';
import type { Manifest } from './worker.entity';

export enum RunState {
  QUEUED = 'QUEUED',
  RUNNING = 'RUNNING',
  NEEDS_INPUT = 'NEEDS_INPUT',
  DONE = 'DONE',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export const UNFINISHED = [
  RunState.QUEUED,
  RunState.RUNNING,
  RunState.NEEDS_INPUT,
];

/** An answer that was taken out of the settings, to ask for it again. */
export interface ReplacedAnswer {
  stepId: string;
  value: Record<string, unknown>;
}

/** One pass of the pipeline over a video. */
@Entity('runs')
// Of the states, these are the unfinished ones
@Index('UQ_runs_unfinished_videoId', ['videoId'], {
  unique: true,
  where: `"state" IN ('QUEUED', 'RUNNING', 'NEEDS_INPUT')`,
})
export class Run extends BaseEntity {
  @Index('IDX_runs_videoId')
  @Column('uuid')
  videoId: string;

  @ManyToOne(() => Video, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'videoId' })
  video?: Video;

  @Column({
    type: 'enum',
    enum: RunState,
    enumName: 'run_state',
    default: RunState.QUEUED,
  })
  state: RunState;

  /** The settings as they were when the run started. */
  @Column('jsonb')
  settings: Record<string, unknown>;

  /** The pipeline's steps, as the first worker to take the run listed them. */
  @Column('jsonb', { nullable: true })
  manifest: Manifest | null;

  /** Steps to run even if the cache has their result. */
  @Column('text', { array: true, default: () => "'{}'" })
  force: string[];

  /** What this run asks again, as it was answered before. */
  @Column('jsonb', { nullable: true })
  replaced: ReplacedAnswer | null;

  @Column('uuid', { nullable: true })
  workerId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt: Date | null;
}
