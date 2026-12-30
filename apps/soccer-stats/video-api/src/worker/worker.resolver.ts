import { UseGuards } from '@nestjs/common';
import { Args, Directive, ID, Mutation, Resolver } from '@nestjs/graphql';

import { WorkerGuard } from '../access/worker.guard';
import { Json } from '../app/json.scalar';
import type { Resource } from '../entities';
import { QueueService } from '../runs/queue.service';
import { ResourceEnum } from '../runs/run.types';

import {
  ClaimedStep,
  NewQuestion,
  ProgressReply,
  StepProgressInput,
  StepResult,
} from './worker.types';

/**
 * The queue, for the video worker. All of it is @inaccessible, so that it is
 * never reached through the gateway, which people use.
 */
@Resolver()
@UseGuards(WorkerGuard)
export class WorkerResolver {
  constructor(private readonly queue: QueueService) {}

  @Mutation(() => ID, {
    description: 'To be called at each start. Gives the id to claim with.',
  })
  @Directive('@inaccessible')
  async registerWorker(
    @Args('name') name: string,
    @Args('manifest', { type: () => Json }) manifest: unknown,
    @Args('resources', { type: () => [ResourceEnum] }) resources: Resource[],
  ): Promise<string> {
    return (await this.queue.register(name, manifest, resources)).id;
  }

  @Mutation(() => ClaimedStep, {
    nullable: true,
    description: 'The next step for these resources, if there is one',
  })
  @Directive('@inaccessible')
  claimStep(
    @Args('workerId', { type: () => ID }) workerId: string,
    @Args('free', { type: () => [ResourceEnum] }) free: Resource[],
  ): Promise<ClaimedStep | null> {
    return this.queue.claim(workerId, free);
  }

  @Mutation(() => ProgressReply, {
    description: 'Also the heartbeat, which has no progress to report',
  })
  @Directive('@inaccessible')
  reportProgress(
    @Args('lease', { type: () => ID }) lease: string,
    @Args('progress', { type: () => StepProgressInput, nullable: true })
    progress?: StepProgressInput,
  ): Promise<ProgressReply> {
    return this.queue.progress(lease, progress ?? null);
  }

  @Mutation(() => Boolean)
  @Directive('@inaccessible')
  async askQuestion(
    @Args('lease', { type: () => ID }) lease: string,
    @Args('question') question: NewQuestion,
  ): Promise<boolean> {
    await this.queue.ask(lease, question);
    return true;
  }

  @Mutation(() => Boolean)
  @Directive('@inaccessible')
  async completeStep(
    @Args('lease', { type: () => ID }) lease: string,
    @Args('result') result: StepResult,
  ): Promise<boolean> {
    await this.queue.complete(lease, result);
    return true;
  }

  @Mutation(() => Boolean)
  @Directive('@inaccessible')
  async failStep(
    @Args('lease', { type: () => ID }) lease: string,
    @Args('error', { description: 'Shown to people' }) error: string,
  ): Promise<boolean> {
    await this.queue.fail(lease, error);
    return true;
  }

  @Mutation(() => Boolean, {
    description: 'Gives a step back, without using up a try',
  })
  @Directive('@inaccessible')
  async releaseStep(
    @Args('lease', { type: () => ID }) lease: string,
  ): Promise<boolean> {
    await this.queue.release(lease);
    return true;
  }

  @Mutation(() => Boolean, {
    description: 'Replaces whole sections, in the run and for later runs',
  })
  @Directive('@inaccessible')
  async saveRunSettings(
    @Args('lease', { type: () => ID }) lease: string,
    @Args('changes', { type: () => Json }) changes: unknown,
  ): Promise<boolean> {
    await this.queue.saveSettings(lease, changes);
    return true;
  }
}
