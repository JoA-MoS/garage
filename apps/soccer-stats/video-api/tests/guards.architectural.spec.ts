import { Module, UseGuards } from '@nestjs/common';
import {
  Mutation,
  Query,
  ResolveField,
  Resolver,
  Subscription,
} from '@nestjs/graphql';

import { AccessModule } from '../src/access/access.module';
import { SignedInGuard } from '../src/access/signed-in.guard';
import { WorkerGuard } from '../src/access/worker.guard';
import { AppModule } from '../src/app/app.module';

import { findOperations } from './support/operations';

@Resolver()
class MixedResolver {
  @Query(() => String)
  @UseGuards(SignedInGuard)
  person() {
    return '';
  }

  @Mutation(() => String)
  @UseGuards(WorkerGuard)
  worker() {
    return '';
  }

  @Query(() => String)
  openQuery() {
    return '';
  }

  @Mutation(() => String)
  openMutation() {
    return '';
  }

  @Subscription(() => String)
  openSubscription() {
    return '';
  }

  // Not an operation: guards don't run on fields
  @ResolveField(() => String)
  field() {
    return '';
  }
}

@Resolver()
@UseGuards(SignedInGuard)
class GuardedResolver {
  @Query(() => String)
  guardedByItsClass() {
    return '';
  }
}

@Module({
  imports: [AccessModule],
  providers: [MixedResolver, GuardedResolver],
})
class ResolversModule {}

@Module({ imports: [ResolversModule] })
class TestModule {}

describe('every operation is for signed-in people or for the worker', () => {
  it('finds the ones that are open to anyone', async () => {
    const { operations, unguarded } = await findOperations(TestModule);

    expect(operations.sort()).toEqual([
      'GuardedResolver.guardedByItsClass',
      'MixedResolver.openMutation',
      'MixedResolver.openQuery',
      'MixedResolver.openSubscription',
      'MixedResolver.person',
      'MixedResolver.worker',
    ]);
    expect(unguarded.sort()).toEqual([
      'MixedResolver.openMutation',
      'MixedResolver.openQuery',
      'MixedResolver.openSubscription',
    ]);
  });

  it('finds none in the video API', async () => {
    const { operations, unguarded } = await findOperations(AppModule);

    // Else this would pass by finding nothing at all
    expect(operations).not.toEqual([]);
    expect(unguarded).toEqual([]);
  });
});
