import { Injectable } from '@nestjs/common';
import { DataSource, QueryFailedError, Repository } from 'typeorm';

import { AccessError } from '../access/access-error';
import { FilmAccess, FilmContext } from '../access/film-access.service';
import { isUuid, Venue } from '../entities';

import { VenueNameTaken } from './venue-error';
import { readVenue } from './venue-validation';
import type { VenueInput } from './venue.types';

const byName = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** The fields of a team. Each method checks that the caller is on its staff. */
@Injectable()
export class VenuesService {
  private readonly venues: Repository<Venue>;

  constructor(
    private readonly access: FilmAccess,
    dataSource: DataSource,
  ) {
    this.venues = dataSource.getRepository(Venue);
  }

  async list(context: FilmContext, teamId: string): Promise<Venue[]> {
    await this.access.assertTeam(context, teamId);
    const found = await this.venues.findBy({ teamId });
    return found.sort((a, b) => byName.compare(a.name, b.name));
  }

  /** @param id of the one to change, if it is not new */
  async save(
    context: FilmContext,
    teamId: string,
    given: VenueInput,
    id?: string | null,
  ): Promise<Venue> {
    await this.access.assertTeam(context, teamId);
    const venue =
      id == null
        ? this.venues.create({ teamId })
        : await this.find(context, id);
    // Somebody of both teams must not move it by mistake
    if (venue.teamId !== teamId) throw new AccessError('FORBIDDEN');

    try {
      return await this.venues.save({ ...venue, ...readVenue(given) });
    } catch (error) {
      if (isNameTaken(error)) throw new VenueNameTaken();
      throw error;
    }
  }

  async delete(context: FilmContext, id: string): Promise<void> {
    const venue = await this.find(context, id);
    await this.venues.delete(venue.id);
  }

  /** One that is not there is refused like another team's. */
  private async find(context: FilmContext, id: string): Promise<Venue> {
    const venue = isUuid(id) ? await this.venues.findOneBy({ id }) : null;
    if (!venue) throw new AccessError('FORBIDDEN');
    await this.access.assertTeam(context, venue.teamId);
    return venue;
  }
}

const isNameTaken = (error: unknown): boolean =>
  error instanceof QueryFailedError &&
  error.driverError.constraint === 'UQ_venues_teamId_name';
