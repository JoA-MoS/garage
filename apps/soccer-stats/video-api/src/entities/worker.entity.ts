import { Column, Entity, Unique } from 'typeorm';

import { BaseEntity } from './base.entity';

export type Resource = 'cpu' | 'gpu';

/** The steps a worker can run, each after those it needs. As the worker lists them. */
export interface Manifest {
  schema_version: number;
  steps: {
    id: string;
    label: string;
    description: string;
    needs: string[];
    outputs: string[];
    /** Those outputs that show a coach what the step did. Older lists lack it. */
    pictures?: string[];
    settings: string[];
    resource: Resource;
    version: number;
  }[];
}

/** A computer that runs steps. */
@Entity('workers')
@Unique(['name'])
export class Worker extends BaseEntity {
  @Column('text')
  name: string;

  @Column('jsonb')
  manifest: Manifest;

  @Column('jsonb')
  resources: Resource[];

  @Column('timestamptz')
  lastSeenAt: Date;
}
