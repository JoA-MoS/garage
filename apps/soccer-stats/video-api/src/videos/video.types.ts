import {
  Field,
  Float,
  ID,
  Int,
  InputType,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';

import { Json } from '../app/json.scalar';
import { VideoState } from '../entities';

registerEnumType(VideoState, { name: 'VideoState' });

@ObjectType('VideoFile')
export class VideoFileType {
  // GraphQL's Int ends at 2 GB
  @Field(() => Float, { description: 'In bytes' })
  size: number;

  @Field()
  uploaded: boolean;
}

@ObjectType('Video', { description: "A game's film" })
export class VideoType {
  @Field(() => ID)
  id: string;

  @Field(() => ID)
  gameId: string;

  @Field(() => ID)
  teamId: string;

  @Field(() => ID)
  ownerId: string;

  @Field(() => VideoState)
  state: VideoState;

  @Field()
  createdAt: Date;

  @Field(() => [VideoFileType], { description: 'In playing order' })
  files: VideoFileType[];
}

@ObjectType('VideoReplay', { description: 'What Replay shows beside the film' })
export class VideoReplayType {
  @Field({
    description:
      'A link to what holds for the whole game. Like all links here, it works for at least four hours.',
  })
  info: string;

  @Field(() => [String], {
    description: 'Links to the tracking, 30 seconds each, in order',
  })
  windows: string[];
}

@ObjectType('VideoSettings', {
  description:
    'What the coach has said about the game, as the pipeline reads it',
})
export class VideoSettingsType {
  @Field(() => Int, { description: 'Changes each time they are saved' })
  version: number;

  @Field(() => Json)
  document: Record<string, unknown>;
}

@InputType()
export class NewVideoFile {
  @Field(() => Float, { description: 'In bytes' })
  size: number;

  @Field({ description: 'mp4, mov or mkv' })
  extension: string;
}

@ObjectType()
export class CreatedVideo {
  @Field(() => VideoType)
  video: VideoType;

  @Field(() => [String], {
    description:
      'Where to send each file with tus, in the order of the files. ' +
      'Valid for 24 hours; then a video that is not complete is removed.',
  })
  uploadUrls: string[];
}
