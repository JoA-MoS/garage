import {
  Field,
  Float,
  ID,
  InputType,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';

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

  @Field(() => [VideoFileType], { description: 'In playing order' })
  files: VideoFileType[];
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
