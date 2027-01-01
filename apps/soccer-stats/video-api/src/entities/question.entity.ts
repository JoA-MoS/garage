import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { BaseEntity } from './base.entity';
import { StepRun } from './step-run.entity';

/** Something a step asks the coach. */
@Entity('questions')
export class Question extends BaseEntity {
  @Index()
  @Column('uuid')
  stepRunId: string;

  @ManyToOne(() => StepRun, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'stepRunId' })
  stepRun?: StepRun;

  @Column('text')
  kind: string;

  @Column('text')
  message: string;

  @Column('text', { array: true, default: () => "'{}'" })
  pictures: string[];

  /** What the page needs to ask it; its shape depends on `kind`. */
  @Column('jsonb')
  details: Record<string, unknown>;

  /** A suggested answer, where the step has one. */
  @Column('jsonb', { nullable: true })
  proposed: unknown;

  /** The section of the settings that the answer goes into. */
  @Column('text')
  settingsPath: string;

  @Column('jsonb', { nullable: true })
  answer: unknown;

  @Column('uuid', { nullable: true })
  answeredBy: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  answeredAt: Date | null;

  /** When a worker saved the answer into the settings. */
  @Column({ type: 'timestamptz', nullable: true })
  appliedAt: Date | null;
}
