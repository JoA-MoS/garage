import type { StatsApi } from './api-under-test';

interface Answer {
  // Whatever the query asked for
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: any;
  errors?: { message: string; extensions: { code: string } }[];
}

/** Sends one operation, signed in as the user with this `clerkId` if given. */
export async function request(
  api: StatsApi,
  query: string,
  { as, variables }: { as?: string; variables?: object } = {},
): Promise<Answer> {
  const response = await fetch(api.url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(as && { authorization: `Bearer ${api.tokenFor(as)}` }),
    },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
}
