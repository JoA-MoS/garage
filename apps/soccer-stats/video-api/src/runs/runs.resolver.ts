import { UseGuards } from '@nestjs/common';
import {
  Args,
  Context,
  Float,
  ID,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
  Subscription,
} from '@nestjs/graphql';

import type { FilmContext } from '../access/film-access.service';
import { SignedInGuard } from '../access/signed-in.guard';
import { Json } from '../app/json.scalar';
import { Run, RunState, StepRun, StepState } from '../entities';
import type { Manifest } from '../entities';
import { mediaLink } from '../media/signed-links';
import { FilmLoaders } from '../videos/film-loaders';
import { VideoType } from '../videos/video.types';

import { filmMinutes, timingKey } from './expected-time';
import { RunEvents } from './run-events';
import { QuestionType, RunStepType, RunType } from './run.types';
import { RunsService } from './runs.service';

/**
 * `RunsService` checks the team of each run's video. Nothing checks it again for
 * the fields of a run, so give out a RunType only after that.
 */
@Resolver(() => RunType)
@UseGuards(SignedInGuard)
export class RunsResolver {
  constructor(
    private readonly runs: RunsService,
    private readonly events: RunEvents,
    private readonly loaders: FilmLoaders,
  ) {}

  @Query(() => RunType)
  run(
    @Context() context: FilmContext,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<RunType> {
    return this.runs.get(context, id);
  }

  @Mutation(() => RunType, {
    description: "Processes a video, with its team's shirt numbers of now",
  })
  startRun(
    @Context() context: FilmContext,
    @Args('videoId', { type: () => ID }) videoId: string,
  ): Promise<RunType> {
    return this.runs.start(context, videoId);
  }

  @Mutation(() => RunType)
  cancelRun(
    @Context() context: FilmContext,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<RunType> {
    return this.runs.cancel(context, id);
  }

  @Mutation(() => RunType, {
    description:
      "Begins a new run that makes this step anew, with the video's settings of now",
  })
  rerunFrom(
    @Context() context: FilmContext,
    @Args('runId', { type: () => ID }) runId: string,
    @Args('stepId', { type: () => ID, description: 'RunStep.stepId' })
    stepId: string,
  ): Promise<RunType> {
    return this.runs.rerunFrom(context, runId, stepId);
  }

  @Mutation(() => RunType, {
    description:
      "For `field` and `groups`: takes that answer out of the video's settings " +
      'and begins a new run, which asks for it again. See `Question.previous`.',
  })
  askAgain(
    @Context() context: FilmContext,
    @Args('runId', { type: () => ID }) runId: string,
    @Args('stepId', { type: () => ID, description: 'RunStep.stepId' })
    stepId: string,
  ): Promise<RunType> {
    return this.runs.askAgain(context, runId, stepId);
  }

  @Mutation(() => RunType)
  answerQuestion(
    @Context() context: FilmContext,
    @Args('id', { type: () => ID }) id: string,
    @Args('answer', { type: () => Json }) answer: unknown,
  ): Promise<RunType> {
    return this.runs.answer(context, id, answer);
  }

  @Subscription(() => RunType, {
    description:
      'The run as it is now, and again after each change, at most about once a second',
    // Reads the run for each item. If that fails, only this item is an error.
    resolve(
      this: RunsResolver,
      _item: unknown,
      { runId }: { runId: string },
      context: FilmContext,
    ) {
      return this.runs.get(context, runId);
    },
  })
  async runUpdated(
    @Context() context: FilmContext,
    @Args('runId', { type: () => ID }) runId: string,
  ): Promise<AsyncIterableIterator<unknown>> {
    // Refused here, it does not even listen
    await this.runs.get(context, runId);
    return this.events.watch(runId);
  }

  @ResolveField(() => [RunStepType], {
    description: 'None until a worker has taken the run',
  })
  async steps(@Parent() { id }: Run): Promise<RunStepType[]> {
    const steps = await this.loaders.steps.load(id);
    const minutes = filmMinutes(steps);
    return steps.map((step) => describe(step, minutes));
  }

  @ResolveField(() => Boolean, {
    description: 'Whether there is work, and no worker seen for a minute',
  })
  async waitingForWorker(@Parent() { state }: Run): Promise<boolean> {
    const hasWork = [RunState.QUEUED, RunState.RUNNING].includes(state);
    return hasWork && !(await this.loaders.isWorkerSeen());
  }
}

@Resolver(() => RunStepType)
export class RunStepResolver {
  constructor(private readonly loaders: FilmLoaders) {}

  @ResolveField(() => QuestionType, {
    nullable: true,
    description: 'The last one it asked. It needs an answer in NEEDS_INPUT.',
  })
  async question(@Parent() step: RunStepType): Promise<QuestionType | null> {
    const question = await this.loaders.question.load(step.id);
    if (!question) return null;
    const pictures = question.pictures.map((name) =>
      mediaLink(step.videoId, `${step.stepId}/question/${name}`),
    );
    const previous = await this.previousAnswer(step);
    return { ...question, pictures, previous };
  }

  @ResolveField(() => Float, {
    nullable: true,
    description:
      'Seconds that it should take, by how long it took for other films. ' +
      'Null if it has not run before, or the length of this film is not known yet.',
  })
  async expectedSeconds(
    @Parent() { stepId, version, filmMinutes: minutes }: RunStepType,
  ): Promise<number | null> {
    if (minutes === null) return null;
    const pace = await this.loaders.pace.load(timingKey(stepId, version));
    return pace === null ? null : pace * minutes;
  }

  /** Also when that run was cancelled, for the settings no longer have it. */
  private async previousAnswer({ videoId, stepId, runCreatedAt }: RunStepType) {
    const runs = await this.loaders.asksAgain.load(videoId);
    const run = runs.find(
      ({ replaced, createdAt }) =>
        replaced?.stepId === stepId && createdAt <= runCreatedAt,
    );
    return run?.replaced?.value ?? null;
  }
}

/** Here and not with the videos, which know nothing of runs. */
@Resolver(() => VideoType)
export class VideoRunsResolver {
  constructor(private readonly loaders: FilmLoaders) {}

  @ResolveField(() => [RunType], { description: 'The latest first' })
  runs(@Parent() { id }: VideoType): Promise<RunType[]> {
    return this.loaders.runs.load(id);
  }
}

/** A step with what the list that its run began with says about it. */
function describe(step: StepRun, minutes: number | null): RunStepType {
  // Read together with the step, by the loader
  const { videoId, manifest, createdAt: runCreatedAt } = step.run as Run;
  const about = (manifest as Manifest).steps.find(
    ({ id }) => id === step.stepId,
  );
  if (!about) throw new Error(`Step ${step.id} is not in its run's list`);
  const { progressDone, progressTotal, progressNote } = step;
  const { startedAt, finishedAt } = step;

  return {
    videoId,
    runCreatedAt,
    filmMinutes: minutes,
    version: about.version,
    id: step.id,
    stepId: step.stepId,
    label: about.label,
    description: about.description,
    needs: about.needs,
    resource: about.resource,
    state: step.state,
    progress:
      progressDone === null
        ? null
        : {
            done: progressDone,
            total: progressTotal,
            note: progressNote ?? '',
          },
    duration:
      startedAt && finishedAt
        ? (finishedAt.getTime() - startedAt.getTime()) / 1000
        : null,
    warnings: step.warnings,
    error: step.error,
    pictures: picturesOf(step, about.pictures).map((name) =>
      mediaLink(videoId, `${step.stepId}/${name}`),
    ),
    measurements: step.measurements,
  };
}

/** The names of those that a finished step has made. */
function picturesOf(
  { state, outputs, pictures: drawn }: StepRun,
  pictures: string[] = [],
): string[] {
  if (![StepState.DONE, StepState.REUSED].includes(state)) return [];
  const made = Array.isArray(outputs) ? outputs : [];
  return [
    ...pictures.filter((name) => made.some((output) => output?.name === name)),
    ...drawn,
  ];
}
