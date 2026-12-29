import { once } from 'node:events';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { json } from 'node:stream/consumers';

interface Membership {
  teamId: string;
  isActive: boolean;
  roles: { role: string }[];
}

export const membership = (
  teamId: string,
  role: string,
  isActive = true,
): Membership => ({ teamId, isActive, roles: [{ role }] });

/** What the stats API answers about someone in these teams. */
export const viewerAnswer = (...myTeamMemberships: Membership[]) => ({
  data: { my: { user: { id: 'stats-user' } }, myTeamMemberships },
});

export type FakeStatsApi = Awaited<ReturnType<typeof startFakeStatsApi>>;

/** Stands in for the stats API where a test needs it to misbehave. */
export async function startFakeStatsApi() {
  const requests: { query: string; authorization?: string }[] = [];
  const api = {
    url: '',
    requests,
    status: 200,
    /** Sent as JSON, or as it is when it is text. */
    answer: viewerAnswer() as object | string,
    /** While true, requests arrive and are never answered. */
    silent: false,
    stop: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
  const server = createServer(async (request, response) => {
    const { query } = (await json(request)) as { query: string };
    requests.push({ query, authorization: request.headers.authorization });
    if (api.silent) return;

    response.statusCode = api.status;
    response.end(
      typeof api.answer === 'string' ? api.answer : JSON.stringify(api.answer),
    );
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');

  api.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return api;
}
