import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { IS_PUBLIC_KEY } from '../auth/public.decorator';

import { GamesResolver } from './games.resolver';

describe('GamesResolver', () => {
  it('requires signing in to list games', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, GamesResolver)).toContain(
      ClerkAuthGuard,
    );
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, GamesResolver.prototype.findAll),
    ).toBeUndefined();
  });
});
