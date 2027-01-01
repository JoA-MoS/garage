import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';

import {
  buildClientSchema,
  buildSchema,
  getIntrospectionQuery,
  GraphQLSchema,
  Kind,
  parse,
  print,
  visit,
} from 'graphql';

import { composeApis } from '../src/apis';

import { runGateway } from './support/gateway-process';

const PROJECT = join(__dirname, '..');
const read = (file: string) => readFileSync(join(PROJECT, file), 'utf8');
/** Without the layout, which prettier decides. */
const normalize = (schema: string) => print(parse(schema));

/** What the video API hides from people: the worker's mutations and types. */
function hiddenByVideo() {
  const mutations: string[] = [];
  const types: string[] = [];
  visit(parse(read('../video-api/schema.graphql')), {
    Directive({ name }, _key, _parent, _path, ancestors) {
      if (name.value !== 'inaccessible') return;
      const node = ancestors.at(-1);
      if (!node || !('kind' in node) || !('name' in node) || !node.name) return;
      const names = node.kind === Kind.FIELD_DEFINITION ? mutations : types;
      names.push((node.name as { value: string }).value);
    },
  });
  return { mutations: mutations.sort(), types: types.sort() };
}

const mutationsOf = (schema: GraphQLSchema) =>
  Object.keys(schema.getMutationType()?.getFields() ?? {});

describe('the supergraph', () => {
  it('the committed supergraph is current', () => {
    const { supergraph, publicSchema } = composeApis();
    // Out of date? Run `pnpm nx compose soccer-stats-gateway`
    expect(normalize(read('supergraph.graphql'))).toBe(normalize(supergraph));
    expect(normalize(read('public.graphql'))).toBe(normalize(publicSchema));
  });

  it('no worker mutation is in public.graphql', () => {
    const hidden = hiddenByVideo();
    expect(hidden.mutations).toEqual([
      'askQuestion',
      'claimStep',
      'completeStep',
      'failStep',
      'registerWorker',
      'releaseStep',
      'reportProgress',
      'saveRunSettings',
    ]);
    expect(hidden.types).toContain('ClaimedStep');

    const schema = buildSchema(read('public.graphql'));
    const mutations = mutationsOf(schema);
    expect(mutations).toEqual(expect.arrayContaining(['startRun']));
    expect(mutations.filter((name) => hidden.mutations.includes(name))).toEqual(
      [],
    );
    expect(hidden.types.filter((name) => schema.getType(name))).toEqual([]);
  });
});

/** An API that gives the same answer to everything, and notes what it got. */
async function startCannedApi(data: object) {
  const received: string[] = [];
  const server = createServer(async (request, response) => {
    received.push(await text(request));
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ data }));
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return {
    // Not localhost: where that has two addresses, a failure comes twice
    url: `http://127.0.0.1:${port}/api/graphql`,
    received,
    stop: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

describe('the gateway on the committed supergraph', () => {
  type CannedApi = Awaited<ReturnType<typeof startCannedApi>>;
  let stats: CannedApi;
  let video: CannedApi;
  let gateway: Awaited<ReturnType<typeof runGateway>>;

  beforeAll(async () => {
    stats = await startCannedApi({
      game: { __typename: 'Game', id: 'game-1', status: 'SCHEDULED' },
    });
    video = await startCannedApi({ saveSettings: { version: 2 } });
    gateway = await runGateway({
      STATS_API_URL: stats.url,
      VIDEO_API_URL: video.url,
    });
  }, 120_000);

  afterAll(async () => {
    await gateway?.stop();
    await stats?.stop();
    await video?.stop();
  });

  const post = (body: BodyInit, init: RequestInit = {}) =>
    fetch(gateway.httpUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      ...init,
    });
  const ask = async (query: string) =>
    (await post(JSON.stringify({ query }))).json();

  it('shows its clients what is in public.graphql', async () => {
    const { data } = await ask(getIntrospectionQuery());
    const shown = buildClientSchema(data);
    const expected = buildSchema(read('public.graphql'));
    expect(mutationsOf(shown).sort()).toEqual(mutationsOf(expected).sort());
    expect(Object.keys(shown.getTypeMap()).sort()).toEqual(
      Object.keys(expected.getTypeMap()).sort(),
    );
  });

  it("refuses a worker's mutation", async () => {
    const asked = video.received.length;
    const answer = await ask('mutation { releaseStep(lease: "lease-1") }');
    expect(answer.data).toBeUndefined();
    expect(answer.errors).toMatchObject([
      { message: expect.stringContaining('Cannot query field "releaseStep"') },
    ]);
    expect(video.received.length).toBe(asked);
  });

  describe('a request', () => {
    // As the video API's own limit
    const LIMIT = 1024 * 1024;
    const saveSettings = (size: number) =>
      JSON.stringify({
        query: `mutation ($document: JSON!) {
          saveSettings(videoId: "video-1", document: $document, basedOn: 1) {
            version
          }
        }`,
        variables: { document: { notes: 'x'.repeat(size) } },
      });

    it('just below 1 MB gets through', async () => {
      const body = saveSettings(LIMIT - 1_000);
      const response = await post(body);
      expect(await response.json()).toEqual({
        data: { saveSettings: { version: 2 } },
      });
      expect(video.received.at(-1)?.length).toBeLessThan(LIMIT);
    });

    it('above 1 MB is refused', async () => {
      const asked = video.received.length;
      const body = saveSettings(LIMIT);
      expect((await post(body)).status).toBe(413);

      // Sent in pieces, without saying how large it is
      const pieces = new Blob([body]).stream();
      const answer = await post(pieces, {
        duplex: 'half',
      } as RequestInit).then(
        ({ status }) => status,
        () => 'cut off', // before all of it was sent
      );
      expect([413, 'cut off']).toContain(answer);
      expect(video.received.length).toBe(asked);
    });
  });

  it('a game keeps its stats while the video API is down', async () => {
    await video.stop();
    const answer = await ask(
      '{ game(id: "game-1") { id status videos { id } } }',
    );
    expect(answer).toMatchObject({
      data: { game: { id: 'game-1', status: 'SCHEDULED', videos: null } },
      errors: [{ message: 'Unexpected error.' }],
    });
  });
});
