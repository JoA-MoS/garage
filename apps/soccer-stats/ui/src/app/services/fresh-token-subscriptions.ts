import { ApolloLink } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import type { GraphQLFormattedError } from 'graphql';
import type { Client } from 'graphql-ws';
import { defer, retry, switchMap, tap, throwError, timer } from 'rxjs';

type SignIn = { authorization?: string };

const FIRST_PAUSE_MS = 1_000;
const LONGEST_PAUSE_MS = 30_000;

/** The gateway's codes for "a new token" and "a new try" may help. */
const WORTH_A_RETRY = ['UNAUTHENTICATED', 'DOWNSTREAM_SERVICE_ERROR'];

const mayPass = (errors: readonly GraphQLFormattedError[]) =>
  errors.every(({ extensions }) =>
    WORTH_A_RETRY.includes(String(extensions?.['code'])),
  );

/**
 * Subscriptions as the gateway needs them. A token lasts about a minute and a
 * socket for hours, so every subscription brings a token of its own. One that
 * ends for a passing reason starts again, for the gateway does not do that.
 */
export function subscriptionsWithFreshTokens(getSignIn: () => Promise<SignIn>) {
  let signIn: SignIn = {};
  const refresh = async () => (signIn = await getSignIn());

  const link = new ApolloLink((operation, forward) => {
    let startedAt = 0;
    let failures = 0;

    return defer(() => {
      startedAt = Date.now();
      return refresh();
    }).pipe(
      switchMap(() => {
        operation.extensions = {
          ...operation.extensions,
          // Read when it is sent. After a lost connection graphql-ws sends the
          // operation again, and `connectionParams` has renewed the token.
          // Empty after a sign-out: without any, the gateway takes the one the
          // socket opened with, which is the previous person's
          get authorization() {
            return signIn.authorization ?? '';
          },
        };
        return forward(operation);
      }),
      tap(({ data, errors }) => {
        // The gateway says it with a result, and then ends the subscription
        if (!data && errors?.length && mayPass(errors)) {
          throw new CombinedGraphQLErrors({ data, errors });
        }
      }),
      retry({
        delay: (error) => {
          if (!CombinedGraphQLErrors.is(error) || !mayPass(error.errors)) {
            return throwError(() => error);
          }
          // One that worked for a while had no part in the earlier failures
          if (Date.now() - startedAt > LONGEST_PAUSE_MS) failures = 0;
          const pauseMs = Math.min(
            FIRST_PAUSE_MS * 2 ** failures++,
            LONGEST_PAUSE_MS,
          );
          console.warn('[WebSocket] Subscription ended, trying again', {
            code: error.errors[0]?.extensions?.['code'],
            pauseMs,
          });
          return timer(pauseMs);
        },
      }),
    );
  });

  return { link, connectionParams: refresh };
}

/** Apollo Client adds a field of its own, and the gateway refuses it. */
export const withStandardFields = (client: Client): Client => ({
  ...client,
  subscribe: ({ query, variables, operationName, extensions }, sink) =>
    client.subscribe({ query, variables, operationName, extensions }, sink),
});
