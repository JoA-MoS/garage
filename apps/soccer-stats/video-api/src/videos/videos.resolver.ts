import { UseGuards } from '@nestjs/common';
import { Args, Context, ID, Mutation, Query, Resolver } from '@nestjs/graphql';

import type { FilmContext } from '../access/film-access.service';
import { SignedInGuard } from '../access/signed-in.guard';

import { CreatedVideo, NewVideoFile, VideoType } from './video.types';
import { VideosService } from './videos.service';

/** `VideosService` checks the team of each video. */
@Resolver(() => VideoType)
@UseGuards(SignedInGuard)
export class VideosResolver {
  constructor(private readonly videos: VideosService) {}

  @Query(() => VideoType)
  video(
    @Context() context: FilmContext,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<VideoType> {
    return this.videos.get(context, id);
  }

  @Mutation(() => CreatedVideo)
  async createVideo(
    @Context() context: FilmContext,
    @Args('gameId', { type: () => ID }) gameId: string,
    @Args('teamId', { type: () => ID }) teamId: string,
    @Args('files', { type: () => [NewVideoFile] }) files: NewVideoFile[],
  ): Promise<CreatedVideo> {
    const video = await this.videos.create(context, gameId, teamId, files);
    return { video, uploadUrls: this.videos.uploadLinks(video) };
  }

  @Mutation(() => Boolean, {
    description: 'Removes the film and everything made from it, for good',
  })
  async deleteVideo(
    @Context() context: FilmContext,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    await this.videos.delete(context, id);
    return true;
  }
}
