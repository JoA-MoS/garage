import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { PubSub } from 'graphql-subscriptions';

import { AuthenticatedUser } from '../auth/authenticated-user.type';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { IS_PUBLIC_KEY } from '../auth/public.decorator';

import { GamesResolver } from './games.resolver';
import { GamesService } from './games.service';

describe('GamesResolver', () => {
  it('requires signing in to list games', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, GamesResolver)).toContain(
      ClerkAuthGuard,
    );
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, GamesResolver.prototype.findAll),
    ).toBeUndefined();
  });

  it('does not update a game the user cannot manage', async () => {
    const update = jest.fn();
    const assertCanUpdateGame = jest
      .fn()
      .mockRejectedValue(new ForbiddenException());
    const resolver = new GamesResolver(
      { update, assertCanUpdateGame } as unknown as GamesService,
      {} as PubSub,
    );

    await expect(
      resolver.updateGame('game-1', {}, { id: 'user-1' } as AuthenticatedUser),
    ).rejects.toThrow(ForbiddenException);
    expect(assertCanUpdateGame).toHaveBeenCalledWith('game-1', {}, 'user-1');
    expect(update).not.toHaveBeenCalled();
  });
});
