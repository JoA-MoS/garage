import {
  Field,
  Float,
  ID,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';

import { Json } from '../app/json.scalar';
import { RunState, StepState } from '../entities';
import type { Resource } from '../entities';

registerEnumType(RunState, { name: 'RunState' });
registerEnumType(StepState, { name: 'StepState' });

/** As an enum of GraphQL, whose names are its values. */
export const ResourceEnum: { [R in Resource]: R } = { cpu: 'cpu', gpu: 'gpu' };
registerEnumType(ResourceEnum, { name: 'Resource' });

@ObjectType('Question', { description: 'Something a step asks the coach' })
export class QuestionType {
  @Field(() => ID)
  id: string;

  @Field({ description: 'Says what `details`, `proposed` and `answer` hold' })
  kind: string;

  @Field()
  message: string;

  @Field(() => [String], {
    description: 'Links that work for at least four hours',
  })
  pictures: string[];

  @Field(() => Json)
  details: unknown;

  @Field(() => Json, { nullable: true })
  proposed: unknown;

  @Field(() => Json, {
    nullable: true,
    description:
      'The earlier answer, if it is being asked again: that section of the ' +
      'settings, or for the groups `groups` and `groups_proposal`',
  })
  previous: unknown;

  @Field(() => Json, { nullable: true })
  answer: unknown;

  @Field(() => Date, { nullable: true })
  answeredAt: Date | null;
}

@ObjectType('StepProgress')
export class StepProgressType {
  @Field(() => Float)
  done: number;

  @Field(() => Float, { nullable: true, description: 'Null if not known' })
  total: number | null;

  @Field()
  note: string;
}

@ObjectType('RunStep')
export class RunStepType {
  /** Not a field: where the pictures of a question are. */
  videoId: string;

  /** Not a field: which earlier answers there were. */
  runCreatedAt: Date;

  /** Not a field: how long the film is, once that is known. */
  filmMinutes: number | null;

  /** Not a field: with which earlier results it compares. */
  version: number;

  @Field(() => ID, { description: 'Of this step in this run' })
  id: string;

  @Field({ description: 'Of this step in every run, as in `needs`' })
  stepId: string;

  @Field()
  label: string;

  @Field()
  description: string;

  @Field(() => [String], { description: 'The stepId of each step it needs' })
  needs: string[];

  @Field(() => ResourceEnum)
  resource: Resource;

  @Field(() => StepState)
  state: StepState;

  @Field(() => StepProgressType, {
    nullable: true,
    description: 'Null unless the step has reported some',
  })
  progress: StepProgressType | null;

  @Field(() => Float, {
    nullable: true,
    description: 'Seconds that its last try took, once it has ended',
  })
  duration: number | null;

  @Field(() => [String])
  warnings: string[];

  @Field(() => String, { nullable: true })
  error: string | null;

  @Field(() => [String], {
    description:
      'Links to what it made for people to look at, once it has finished. ' +
      'They work for at least four hours.',
  })
  pictures: string[];

  @Field(() => Json, {
    nullable: true,
    description: 'Numbers about its result, by name',
  })
  measurements: Record<string, number | null> | null;
}

@ObjectType('Run', { description: 'One pass of the pipeline over a video' })
export class RunType {
  @Field(() => ID)
  id: string;

  @Field(() => ID)
  videoId: string;

  @Field(() => RunState)
  state: RunState;

  @Field()
  createdAt: Date;

  @Field(() => Date, { nullable: true })
  startedAt: Date | null;

  @Field(() => Date, { nullable: true })
  finishedAt: Date | null;
}
