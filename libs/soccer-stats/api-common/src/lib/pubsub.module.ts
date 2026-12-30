import { DynamicModule, Global, Module } from '@nestjs/common';
import createSubscriber from 'pg-listen';

import {
  PostgresPubSub,
  type PgListenSubscriberFactory,
  type PostgresPubSubOptions,
  type PubSubChannelEvents,
} from './postgres-pubsub';

export const PG_LISTEN_SUBSCRIBER_FACTORY = 'PG_LISTEN_SUBSCRIBER_FACTORY';

/** How to reach Postgres, as `pg` takes it. */
export type PgListenConnection = NonNullable<
  Parameters<typeof createSubscriber>[0]
>;

/**
 * Shared PubSub module for GraphQL subscriptions.
 *
 * This module provides a SINGLE PubSub instance across the entire application.
 * All modules that need to publish or subscribe to events should inject 'PUB_SUB'
 * instead of creating their own instance.
 *
 * Why this matters:
 * - GraphQL subscriptions work by publishing events to a PubSub instance
 * - Subscribers listen on the same instance to receive events
 * - If modules create separate PubSub instances, events published to one
 *   instance won't reach subscribers on another instance
 * - This breaks cross-client updates (e.g., multiple browser tabs)
 *
 * The PubSub instance is backed by Postgres LISTEN/NOTIFY (see
 * `postgres-pubsub.ts` and the soccer-stats API's `docs/SUBSCRIPTIONS.md`), so this also holds
 * across multiple ECS tasks, not just within one process. The LISTEN
 * connection is opened lazily and released when idle so Aurora can pause.
 */
@Global() // Makes PUB_SUB available to all modules without explicit imports
@Module({})
export class PubSubModule {
  /** `connection` is only called once something needs to LISTEN or NOTIFY. */
  static forRoot(
    connection: () => PgListenConnection,
    options: PostgresPubSubOptions = {},
  ): DynamicModule {
    return {
      module: PubSubModule,
      providers: [
        {
          provide: PG_LISTEN_SUBSCRIBER_FACTORY,
          useValue: (() =>
            createSubscriber<PubSubChannelEvents>(
              connection(),
            )) satisfies PgListenSubscriberFactory,
        },
        {
          provide: 'PUB_SUB',
          inject: [PG_LISTEN_SUBSCRIBER_FACTORY],
          useFactory: (createListenSubscriber: PgListenSubscriberFactory) =>
            new PostgresPubSub(createListenSubscriber, options),
        },
      ],
      exports: ['PUB_SUB'],
    };
  }
}
