/**
 * What only the video worker sends and gets. Each type is @inaccessible, like
 * the mutations that use it: the gateway shows neither.
 */
import {
  Directive,
  Field,
  Float,
  ID,
  InputType,
  Int,
  ObjectType,
} from '@nestjs/graphql';

import { Json } from '../app/json.scalar';

@Directive('@inaccessible')
@ObjectType({ description: 'What was asked, and what the coach answered' })
export class ClaimedAnswer {
  @Field()
  kind: string;

  @Field()
  message: string;

  @Field(() => [String], { description: 'File names' })
  pictures: string[];

  @Field(() => Json)
  details: unknown;

  @Field(() => Json, { nullable: true })
  proposed: unknown;

  @Field()
  settingsPath: string;

  @Field(() => Json)
  answer: unknown;
}

@Directive('@inaccessible')
@ObjectType()
export class ClaimedStep {
  @Field(() => ID, { description: 'To report with' })
  lease: string;

  @Field(() => ID)
  runId: string;

  @Field(() => ID)
  videoId: string;

  @Field(() => ID)
  stepId: string;

  @Field(() => Int)
  version: number;

  @Field({ description: 'Whether to run it even if the cache has a result' })
  force: boolean;

  @Field(() => Json)
  settings: unknown;

  @Field(() => ClaimedAnswer, {
    nullable: true,
    description: 'Until saveRunSettings has saved its section',
  })
  answer: ClaimedAnswer | null;
}

@Directive('@inaccessible')
@ObjectType()
export class ProgressReply {
  @Field({ description: 'Whether the run was cancelled: stop, then release' })
  cancel: boolean;
}

@Directive('@inaccessible')
@InputType()
export class StepProgressInput {
  @Field(() => Float)
  done: number;

  @Field(() => Float, { nullable: true })
  total?: number | null;

  @Field({ defaultValue: '' })
  note: string;
}

@Directive('@inaccessible')
@InputType()
export class NewQuestion {
  @Field()
  kind: string;

  @Field()
  message: string;

  @Field(() => [String], {
    description: 'File names, in the folder `question` of the step',
  })
  pictures: string[];

  @Field(() => Json, { description: 'An object' })
  details: Record<string, unknown>;

  @Field(() => Json, { nullable: true })
  proposed: unknown;

  @Field({ description: 'The section of the settings that the answer changes' })
  settingsPath: string;
}

@Directive('@inaccessible')
@InputType()
export class StepOutput {
  @Field()
  name: string;

  // GraphQL's Int ends at 2 GB
  @Field(() => Float, { description: 'In bytes' })
  size: number;
}

@Directive('@inaccessible')
@InputType()
export class StepResult {
  @Field({ description: 'Whether an earlier result still fitted' })
  reused: boolean;

  @Field()
  cacheKey: string;

  @Field(() => [StepOutput])
  outputs: StepOutput[];

  @Field(() => Json, { description: 'Numbers, or null, by name' })
  measurements: Record<string, number | null>;

  @Field(() => [String])
  warnings: string[];

  @Field(() => [String], {
    defaultValue: [],
    description:
      'Made to show the result, not among `outputs`: "pictures/<number>.jpg"',
  })
  pictures: string[];
}
