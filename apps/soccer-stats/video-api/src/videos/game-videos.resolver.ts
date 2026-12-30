import {
  Context,
  Directive,
  Field,
  ID,
  ObjectType,
  Parent,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';

import { FilmAccess } from '../access/film-access.service';
import type { FilmContext } from '../access/film-access.service';
import { isUuid } from '../entities';

import { FilmLoaders } from './film-loaders';
import { VideoType } from './video.types';

/** The stats API's game, to which this API adds its film. */
@ObjectType('Game')
@Directive('@key(fields: "id")')
export class GameType {
  @Field(() => ID)
  id: string;
}

/**
 * Anyone can ask for a game through `_entities`, with any id, and guards don't
 * run on fields. So `videos` itself decides who sees what.
 */
@Resolver(() => GameType)
export class GameVideosResolver {
  constructor(
    private readonly access: FilmAccess,
    private readonly loaders: FilmLoaders,
  ) {}

  /** @throws UNAUTHENTICATED, or SERVICE_UNAVAILABLE: an empty list would look like missing film */
  @ResolveField(() => [VideoType], {
    // Else an error here would take the whole game with it
    nullable: true,
    description:
      "The film of the caller's own team, the latest first. Empty for whoever " +
      "is not on a team's staff. Null, with an error, if that can't be told.",
  })
  async videos(
    @Parent() { id }: GameType,
    @Context() context: FilmContext,
  ): Promise<VideoType[]> {
    const { filmTeamIds } = await this.access.viewer(context);
    // One bad id would fail the query for all games. The caller may have sent
    // anything, not only text.
    if (typeof id !== 'string' || !isUuid(id)) return [];

    // Both teams of a game may have film
    const videos = await this.loaders.videosOfGame.load(id);
    return videos.filter(({ teamId }) => filmTeamIds.has(teamId));
  }
}
