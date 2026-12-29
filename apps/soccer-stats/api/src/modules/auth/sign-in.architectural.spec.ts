import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';

import { UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';

import { EntityLookupsResolver } from '../federation/entity-lookups.resolver';
import { UsersService } from '../users/users.service';

import { AuthenticationService } from './authentication.service';
import { ClerkAuthGuard } from './clerk-auth.guard';
import { ClerkService } from './clerk.service';
import { IS_PUBLIC_KEY } from './public.decorator';

/**
 * Teams hold children's names, emails and birth dates, and nearly every type
 * leads to a team (game -> team -> members -> user). So every query, mutation
 * and subscription needs sign-in, except those listed here. Add to the list
 * only what can't lead to a person, a team or a game.
 */
const OPEN = [
  'EventTypesResolver.findAll',
  'EventTypesResolver.findByCategory',
  'EventTypesResolver.findByName',
  'EventTypesResolver.findOne',
  'GameFormatsResolver.findAll',
  'GameFormatsResolver.findOne',
  // Returns null when signed out
  'MyResolver.getMy',
];

/** Every method of every resolver. */
function* resolverMethods() {
  const modulesDir = path.join(__dirname, '..');
  const files = fs
    .readdirSync(modulesDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.resolver.ts'));

  for (const file of files) {
    const exports = require(path.join(modulesDir, file)) as object;
    for (const resolver of Object.values(exports)) {
      if (typeof resolver !== 'function' || !resolver.prototype) continue;

      for (const name of Object.getOwnPropertyNames(resolver.prototype)) {
        const handler = resolver.prototype[name];
        if (typeof handler === 'function') yield { resolver, name, handler };
      }
    }
  }
}

describe('Sign-in Architecture', () => {
  it('requires sign-in for everything but the listed operations', () => {
    const open: string[] = [];
    let checked = 0;

    for (const { resolver, name, handler } of resolverMethods()) {
      if (
        !['Query', 'Mutation', 'Subscription'].includes(
          Reflect.getMetadata('graphql:resolver_type', handler),
        )
      ) {
        continue;
      }
      checked++;

      const guards = [resolver, handler].flatMap(
        (target) => Reflect.getMetadata(GUARDS_METADATA, target) ?? [],
      );
      const isPublic = [resolver, handler].some((target) =>
        Reflect.getMetadata(IS_PUBLIC_KEY, target),
      );
      if (isPublic || !guards.includes(ClerkAuthGuard)) {
        open.push(`${resolver.name}.${name}`);
      }
    }

    // Guards against finding nothing if @nestjs/graphql renames its metadata
    expect(checked).toBeGreaterThan(80);
    expect(open.sort()).toEqual(OPEN);
  });

  // Guards don't run on @ResolveReference methods, by which other subgraphs
  // look things up, so those must check for themselves
  it('requires sign-in for every entity lookup', async () => {
    const lookups = [...resolverMethods()].filter(({ handler }) =>
      Reflect.getMetadata('graphql:resolve_reference', handler),
    );
    expect(lookups.map(({ name }) => name).sort()).toEqual([
      'findGame',
      'findTeam',
      'findTeamMember',
    ]);

    const authentication = new AuthenticationService(
      {} as ClerkService,
      {} as UsersService,
    );
    for (const { resolver, handler } of lookups) {
      // The one place where each lookup is known to check
      expect(resolver).toBe(EntityLookupsResolver);
      await expect(
        handler.call(
          new EntityLookupsResolver(authentication),
          { id: 'some-id' },
          { req: { headers: {} } },
        ),
      ).rejects.toThrow(UnauthorizedException);
    }
  });
});
