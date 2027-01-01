import { UseGuards } from '@nestjs/common';
import { Args, Context, ID, Mutation, Query, Resolver } from '@nestjs/graphql';

import type { FilmContext } from '../access/film-access.service';
import { SignedInGuard } from '../access/signed-in.guard';

import { VenueInput, VenueType } from './venue.types';
import { VenuesService } from './venues.service';

@Resolver(() => VenueType)
@UseGuards(SignedInGuard)
export class VenuesResolver {
  constructor(private readonly service: VenuesService) {}

  @Query(() => [VenueType], { description: 'By name' })
  venues(
    @Context() context: FilmContext,
    @Args('teamId', { type: () => ID }) teamId: string,
  ): Promise<VenueType[]> {
    return this.service.list(context, teamId);
  }

  @Mutation(() => VenueType, {
    description:
      'Refused with VENUE_NAME_TAKEN if another field of the team has this name. ' +
      'Games keep the sizes that they have.',
  })
  saveVenue(
    @Context() context: FilmContext,
    @Args('teamId', { type: () => ID }) teamId: string,
    @Args('venue') venue: VenueInput,
    @Args('id', {
      type: () => ID,
      nullable: true,
      description: 'Of the one to change. Without it, a new one is made.',
    })
    id?: string | null,
  ): Promise<VenueType> {
    return this.service.save(context, teamId, venue, id);
  }

  @Mutation(() => Boolean, { description: 'Games keep the sizes they have' })
  async deleteVenue(
    @Context() context: FilmContext,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    await this.service.delete(context, id);
    return true;
  }
}
