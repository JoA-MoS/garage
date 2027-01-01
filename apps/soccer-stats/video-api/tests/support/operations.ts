import 'reflect-metadata';
import { Type } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { MetadataScanner, ModulesContainer, NestFactory } from '@nestjs/core';

import { SignedInGuard } from '../../src/access/signed-in.guard';
import { WorkerGuard } from '../../src/access/worker.guard';

/**
 * Every query, mutation and subscription that a module and its imports offer,
 * those of them that let anyone in, and those for the worker.
 */
export async function findOperations(module: Type) {
  // Preview: finds all classes but creates none, so it needs no database
  const app = await NestFactory.create(module, {
    preview: true,
    logger: false,
    abortOnError: false,
  });
  const operations: string[] = [];
  const unguarded: string[] = [];
  const forWorker: string[] = [];

  for (const { providers } of app.get(ModulesContainer).values()) {
    for (const { metatype } of providers.values()) {
      const prototype = metatype?.prototype;
      if (!prototype) continue;

      // Includes the methods that a resolver inherits
      for (const method of new MetadataScanner().getAllMethodNames(prototype)) {
        const handler = prototype[method];
        const type = Reflect.getMetadata('graphql:resolver_type', handler);
        if (!['Query', 'Mutation', 'Subscription'].includes(type)) continue;

        const name = `${metatype.name}.${method}`;
        operations.push(name);
        const guards = [metatype, handler].flatMap(
          (target) => Reflect.getMetadata(GUARDS_METADATA, target) ?? [],
        );
        if (!guards.includes(SignedInGuard) && !guards.includes(WorkerGuard)) {
          unguarded.push(name);
        }
        if (guards.includes(WorkerGuard)) forWorker.push(name);
      }
    }
  }
  return { operations, unguarded, forWorker };
}
