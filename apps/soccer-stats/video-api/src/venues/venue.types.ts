import { Field, Float, ID, InputType, ObjectType } from '@nestjs/graphql';

import { Json } from '../app/json.scalar';
import type { BoxSizes } from '../entities';

@ObjectType('Venue', { description: 'A field that a team plays on' })
export class VenueType {
  @Field(() => ID)
  id: string;

  @Field(() => ID)
  teamId: string;

  @Field()
  name: string;

  @Field(() => Float)
  lengthM: number;

  @Field(() => Float)
  widthM: number;

  @Field(() => Json, {
    nullable: true,
    description:
      'In metres, as `field.boxes` in the settings. Null for the usual ones.',
  })
  boxes: BoxSizes | null;

  @Field(() => [String], { description: 'As `field.snap_lines`' })
  snapLines: string[];
}

@InputType()
export class VenueInput {
  @Field({ description: 'Up to 80 characters' })
  name: string;

  @Field(() => Float)
  lengthM: number;

  @Field(() => Float)
  widthM: number;

  @Field(() => Json, { nullable: true, description: 'All six, or null' })
  boxes?: unknown;

  @Field(() => [String])
  snapLines: string[];
}
