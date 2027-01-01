import { Column, Entity, JoinColumn, ManyToOne, Unique } from 'typeorm';

import { BaseEntity } from './base.entity';
import { Run } from './run.entity';

export enum StepState {
  WAITING = 'WAITING',
  READY = 'READY',
  RUNNING = 'RUNNING',
  NEEDS_INPUT = 'NEEDS_INPUT',
  DONE = 'DONE',
  REUSED = 'REUSED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

/** One step of a run. */
@Entity('step_runs')
@Unique(['runId', 'stepId'])
export class StepRun extends BaseEntity {
  @Column('uuid')
  runId: string;

  @ManyToOne(() => Run, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'runId' })
  run?: Run;

  @Column('text')
  stepId: string;

  /** Where it comes in the pipeline. */
  @Column('int')
  position: number;

  @Column({
    type: 'enum',
    enum: StepState,
    enumName: 'step_state',
    default: StepState.WAITING,
  })
  state: StepState;

  /** Held by the worker that runs the step, which reports with it. */
  @Column('uuid', { nullable: true })
  lease: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  leaseExpiresAt: Date | null;

  @Column('int', { default: 0 })
  tries: number;

  // Progress is null until the step reports some
  @Column('double precision', { nullable: true })
  progressDone: number | null;

  @Column('double precision', { nullable: true })
  progressTotal: number | null;

  @Column('text', { nullable: true })
  progressNote: string | null;

  @Column('text', { nullable: true })
  cacheKey: string | null;

  @Column('jsonb', { nullable: true })
  outputs: unknown;

  /** One is null if it came out as no number. */
  @Column('jsonb', { nullable: true })
  measurements: Record<string, number | null> | null;

  @Column('text', { array: true, default: () => "'{}'" })
  warnings: string[];

  /** Made to show the result, besides those among its outputs. */
  @Column('text', { array: true, default: () => "'{}'" })
  pictures: string[];

  @Column('text', { nullable: true })
  error: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt: Date | null;
}
