import { Column, Entity, Index } from 'typeorm';

import { BaseEntity } from './base.entity';

/** In metres, as `boxes` in a game's settings. */
export type BoxSizes = Record<string, number>;

/**
 * A field that a team plays on. A game's settings get a copy of its sizes, so
 * nothing that happens to it later changes a game.
 */
@Entity('venues')
// On lower("name"), which TypeORM can't say. See the migration
@Index('UQ_venues_teamId_name', { synchronize: false })
export class Venue extends BaseEntity {
  /** In the stats API. */
  @Column('uuid')
  teamId: string;

  @Column('text')
  name: string;

  @Column('double precision')
  lengthM: number;

  @Column('double precision')
  widthM: number;

  /** Null means the usual ones. */
  @Column('jsonb', { nullable: true })
  boxes: BoxSizes | null;

  @Column('text', { array: true })
  snapLines: string[];
}
