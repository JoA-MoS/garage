import { UseGuards } from '@nestjs/common';
import {
  Args,
  Context,
  ID,
  Int,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';

import type { FilmContext } from '../access/film-access.service';
import { SignedInGuard } from '../access/signed-in.guard';
import { Json } from '../app/json.scalar';
import { mediaLink } from '../media/signed-links';
import { FilmFiles } from '../storage/film-files';

import { FilmLoaders } from './film-loaders';
import { SettingsService } from './settings.service';
import {
  CreatedVideo,
  NewVideoFile,
  VideoReplayType,
  VideoSettingsType,
  VideoType,
} from './video.types';
import { VideosService } from './videos.service';

/** What the worker makes of the files, in playing order. */
const FILM = 'prepare/video.mp4';
/** The step that prepares Replay, and its files. */
const REPLAY = 'replay';
const REPLAY_INFO = 'replay.json';
const WINDOW = /^window-\d{4}\.json\.gz$/;

/**
 * `VideosService` checks the team of each video. Nothing checks it again for the
 * fields of a video, so give out a VideoType only after that.
 */
@Resolver(() => VideoType)
@UseGuards(SignedInGuard)
export class VideosResolver {
  constructor(
    private readonly videos: VideosService,
    private readonly settings: SettingsService,
    private readonly loaders: FilmLoaders,
    private readonly files: FilmFiles,
  ) {}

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

  @Mutation(() => VideoSettingsType, {
    description:
      'Replaces the whole document. Refused with SETTINGS_CHANGED if there is ' +
      'a newer version than the one it is based on. Runs keep their own copy.',
  })
  async saveSettings(
    @Context() context: FilmContext,
    @Args('videoId', { type: () => ID }) videoId: string,
    @Args('document', { type: () => Json }) document: unknown,
    @Args('basedOn', { type: () => Int, description: 'VideoSettings.version' })
    basedOn: number,
  ): Promise<VideoSettingsType> {
    await this.videos.get(context, videoId);
    return this.settings.replace(videoId, document, basedOn);
  }

  @ResolveField(() => String, {
    nullable: true,
    description:
      'A link to all files as one film, once they are joined. It works for at least four hours.',
  })
  async film(@Parent() { id }: VideoType): Promise<string | null> {
    return (await this.files.find(id, FILM)) && mediaLink(id, FILM);
  }

  @ResolveField(() => VideoReplayType, {
    nullable: true,
    description:
      'What Replay shows beside the film. Null until a run has prepared it.',
  })
  async replay(@Parent() { id }: VideoType): Promise<VideoReplayType | null> {
    const names = await this.files.list(id, REPLAY);
    const windows = names.filter((name) => WINDOW.test(name));
    if (!names.includes(REPLAY_INFO) || !windows.length) return null;
    const link = (name: string) => mediaLink(id, `${REPLAY}/${name}`);
    return { info: link(REPLAY_INFO), windows: windows.map(link) };
  }

  @ResolveField('settings', () => VideoSettingsType)
  async settingsOf(@Parent() { id }: VideoType): Promise<VideoSettingsType> {
    const settings = await this.loaders.settings.load(id);
    if (!settings) throw new Error(`Video ${id} has no settings`);
    return settings;
  }
}
