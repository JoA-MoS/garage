import { setTimeout as delay } from 'node:timers/promises';

import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { PubSub } from 'graphql-subscriptions';

import { PUBSUB_RESUMED } from '@garage/soccer-stats/api-common';

const RUN_UPDATED = 'runUpdated';
const PAUSE_MS = 1_000;
const REREAD_MS = 30_000;

/** All that is sent: whoever hears of it reads the run again. */
interface RunUpdated {
  runId: string;
}

/** A run whose last event was sent less than a second ago. */
interface Recent {
  /** Whether it has changed since. */
  isDue: boolean;
  sending: Promise<void>;
}

/** Tells every process of this API which runs have changed. */
@Injectable()
export class RunEvents implements OnModuleDestroy {
  private readonly logger = new Logger(RunEvents.name);
  private readonly recent = new Map<string, Recent>();
  private isStopped = false;

  constructor(@Inject('PUB_SUB') private readonly pubSub: PubSub) {}

  /**
   * To be called once the change is committed. Never throws.
   *
   * Sends at once, then at most once a second, and always sends the last change.
   */
  changed(runId: string): void {
    if (this.isStopped) return;
    const recent = this.recent.get(runId);
    if (recent) recent.isDue = true;
    else void this.sendWhileDue(runId);
  }

  /**
   * Gives an item at once, and one after each change from then on; changes that
   * come before the next item is asked for share one. The items say nothing.
   * Already listens when it is returned, and until its `return()`.
   */
  async watch(runId: string): Promise<AsyncIterableIterator<unknown>> {
    // One flag and no queue: a reading shows all changes before it, so whoever
    // reads slowly has at most one more to do. At first for the run as it is.
    let isDue = true;
    let isEnded = false;
    let wake: () => void = () => undefined;
    const add = () => {
      isDue = true;
      wake();
    };

    // `waitingForWorker` turns with the clock, and a silent worker changes
    // nothing that would be sent: so the run is read again now and then
    const timer = setInterval(add, REREAD_MS).unref();
    const subscriptions: number[] = [];
    const stop = () => {
      clearInterval(timer);
      for (const id of subscriptions.splice(0)) this.pubSub.unsubscribe(id);
    };
    try {
      subscriptions.push(
        await this.pubSub.subscribe(RUN_UPDATED, (updated: RunUpdated) => {
          if (updated.runId === runId) add();
        }),
      );
      // Events may have been missed
      subscriptions.push(await this.pubSub.subscribe(PUBSUB_RESUMED, add));
    } catch (error) {
      stop();
      throw error;
    }

    // Not an async generator: its return() would wait for the next change, so
    // whoever leaves a quiet run would be listened for until then
    const watched: AsyncIterableIterator<unknown> = {
      [Symbol.asyncIterator]: () => watched,
      next: async () => {
        while (!isDue && !isEnded) {
          await new Promise<void>((resolve) => (wake = resolve));
        }
        // Before the run is read, so that a change meanwhile counts again
        isDue = false;
        return { value: undefined, done: isEnded };
      },
      return: async () => {
        stop();
        isEnded = true;
        wake();
        return { value: undefined, done: true };
      },
    };
    return watched;
  }

  /** Sends what is left. */
  async onModuleDestroy(): Promise<void> {
    this.isStopped = true;
    await Promise.all(
      [...this.recent].map(async ([runId, recent]) => {
        await recent.sending;
        if (!recent.isDue) return;
        recent.isDue = false;
        await this.send(runId);
      }),
    );
  }

  private async sendWhileDue(runId: string): Promise<void> {
    const recent: Recent = { isDue: true, sending: Promise.resolve() };
    this.recent.set(runId, recent);
    while (recent.isDue) {
      recent.isDue = false;
      recent.sending = this.send(runId).then((isSent) => {
        if (!isSent) recent.isDue = true;
      });
      await recent.sending;
      // Without ref, so that it keeps no process alive
      await delay(PAUSE_MS, undefined, { ref: false });
    }
    this.recent.delete(runId);
  }

  /** @returns whether it worked */
  private async send(runId: string): Promise<boolean> {
    try {
      await this.pubSub.publish(RUN_UPDATED, { runId } satisfies RunUpdated);
      return true;
    } catch (error) {
      const { code, name } = error as Error & { code?: string };
      this.logger.warn(
        `Could not announce a change of run ${runId}: ${code ?? name}`,
      );
      return false;
    }
  }
}
