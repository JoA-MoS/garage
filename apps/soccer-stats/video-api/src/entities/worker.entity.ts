import { Column, Entity, Unique } from 'typeorm';

import { BaseEntity } from './base.entity';

/** A computer that runs steps. */
@Entity('workers')
@Unique(['name'])
export class Worker extends BaseEntity {
  @Column('text')
  name: string;

  @Column('jsonb')
  manifest: Record<string, unknown>;

  @Column('jsonb')
  resources: string[];

  @Column('timestamptz')
  lastSeenAt: Date;
}
