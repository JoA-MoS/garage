import { ApolloClient, ApolloLink, gql, InMemoryCache } from '@apollo/client';
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { subscriptionsWithFreshTokens } from './fresh-token-subscriptions';

const MINUTE = 60_000;

describe('a subscription that keeps failing', () => {
  let startedAt: number[];
  let lastsMs: number;

  beforeEach(() => {
    vi.useFakeTimers();
    startedAt = [];
    lastsMs = 1;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Follows a server that refuses each time after `lastsMs`. */
  function follow() {
    const server = new ApolloLink(
      () =>
        new Observable((observer) => {
          startedAt.push(Date.now());
          observer.next({ data: { changed: 'ok' } });
          const code = 'DOWNSTREAM_SERVICE_ERROR';
          const errors = [{ message: 'Down', extensions: { code } }];
          const end = setTimeout(() => observer.next({ errors }), lastsMs);
          return () => clearTimeout(end);
        }),
    );
    const { link } = subscriptionsWithFreshTokens(async () => ({}));
    return new ApolloClient({
      link: link.concat(server),
      cache: new InMemoryCache(),
    })
      .subscribe({ query: gql('subscription { changed }') })
      .subscribe({});
  }

  const pauses = () =>
    startedAt.slice(1).map((start, i) => start - startedAt[i] - lastsMs);

  it('pauses longer each time, up to half a minute', async () => {
    const following = follow();
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    following.unsubscribe();
    expect(pauses()).toEqual([1e3, 2e3, 4e3, 8e3, 16e3, 30e3, 30e3]);
  });

  it('begins with a short pause again after it has worked for a while', async () => {
    lastsMs = MINUTE;
    const following = follow();
    await vi.advanceTimersByTimeAsync(4 * MINUTE);
    following.unsubscribe();
    expect(pauses()).toEqual([1e3, 1e3, 1e3]);
  });

  it('stays ended when nobody follows it any more', async () => {
    const following = follow();
    await vi.advanceTimersByTimeAsync(500);
    following.unsubscribe();
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(startedAt).toHaveLength(1);
  });
});
