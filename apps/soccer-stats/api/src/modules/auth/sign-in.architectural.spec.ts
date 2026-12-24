import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';

import { GUARDS_METADATA } from '@nestjs/common/constants';

import { ClerkAuthGuard } from './clerk-auth.guard';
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

describe('Sign-in Architecture', () => {
  it('requires sign-in for everything but the listed operations', () => {
    const modulesDir = path.join(__dirname, '..');
    const files = fs
      .readdirSync(modulesDir, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.resolver.ts'));
    const open: string[] = [];
    let checked = 0;

    for (const file of files) {
      const exports = require(path.join(modulesDir, file)) as object;
      for (const resolver of Object.values(exports)) {
        if (typeof resolver !== 'function' || !resolver.prototype) continue;

        for (const name of Object.getOwnPropertyNames(resolver.prototype)) {
          const handler = resolver.prototype[name];
          if (
            typeof handler !== 'function' ||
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
      }
    }

    // Guards against finding nothing if @nestjs/graphql renames its metadata
    expect(checked).toBeGreaterThan(80);
    expect(open.sort()).toEqual(OPEN);
  });
});
