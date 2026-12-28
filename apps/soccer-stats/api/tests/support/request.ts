import type { StatsApi } from './api-under-test';

interface Answer {
  // Whatever the query asked for
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: any;
  errors?: { message: string; extensions: { code: string } }[];
}

/**
 * Sends one operation, signed in as the user with this `clerkId` if given, or
 * with a token of your own.
 */
export async function request(
  api: StatsApi,
  query: string,
  {
    as,
    token = as && api.tokenFor(as),
    variables,
  }: { as?: string; token?: string; variables?: object } = {},
): Promise<Answer> {
  const response = await fetch(api.url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
}
