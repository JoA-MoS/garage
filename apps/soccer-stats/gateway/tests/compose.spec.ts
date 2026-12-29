import { buildSchema } from 'graphql';

import { compose } from '../src/compose';

const subgraph = (name: string, types: string) => ({
  name,
  url: `http://${name}.invalid/api/graphql`,
  sdl: /* GraphQL */ `
    extend schema
      @link(
        url: "https://specs.apollo.dev/federation/v2.3"
        import: ["@key", "@inaccessible"]
      )
    ${types}
  `,
});

describe('compose', () => {
  it('two subgraphs that disagree fail with both names', () => {
    const disagreeing = [
      subgraph(
        'stats',
        `type Query { games: Int }
         type Game @key(fields: "id") { id: ID!, size: Int, day: Int }`,
      ),
      subgraph(
        'video',
        `type Query { videos: Int }
         type Game @key(fields: "id") { id: ID!, size: String, day: String }`,
      ),
    ];
    // Every disagreement, not only the first
    for (const field of ['Game.size', 'Game.day']) {
      expect(() => compose(disagreeing)).toThrow(
        new RegExp(`"${field}" .*"stats".*"video"`),
      );
    }
  });

  it('an error about no subgraph in particular still names them', () => {
    const withoutQueries = [
      subgraph('stats', 'type Game { id: ID! }'),
      subgraph('video', 'type Video { id: ID! }'),
    ];
    expect(() => compose(withoutQueries)).toThrow(
      /stats, video[^]*No queries found/,
    );
  });

  it('the supergraph holds the address of each subgraph', () => {
    const { supergraph } = compose([
      subgraph('stats', 'type Query { games: Int }'),
      subgraph('video', 'type Query { videos: Int }'),
    ]);
    expect(supergraph).toContain('"http://stats.invalid/api/graphql"');
    expect(supergraph).toContain('"http://video.invalid/api/graphql"');
  });

  it('the public schema has nothing hidden, unused or internal', () => {
    const { publicSchema } = compose([
      subgraph(
        'stats',
        `type Query { game: Game }
         type Game @key(fields: "id") { id: ID! }`,
      ),
      subgraph(
        'video',
        `type Query { step: Step }
         type Mutation {
           cancelStep(id: ID!): Step
           claimStep(input: ClaimInput!): ClaimedStep @inaccessible
         }
         type Game @key(fields: "id") { id: ID!, steps: [Step!]! }
         type Step { state: StepState!, problem: Problem }
         enum StepState { READY DONE }
         input ClaimInput { worker: WorkerKind! }
         enum WorkerKind { CPU GPU }
         type ClaimedStep { step: Step!, lease: Lease! }
         type Lease { seconds: Int! }
         interface Problem { text: String! }
         type LostFile implements Problem { text: String!, file: FileKind! }
         enum FileKind { FILM TRACKS }`,
      ),
    ]);

    const names = Object.keys(buildSchema(publicSchema).getTypeMap());
    const builtIn = /^(__.*|String|Boolean|ID|Int|Float)$/;
    expect(names.filter((name) => !builtIn.test(name)).sort()).toEqual([
      'FileKind',
      'Game',
      'LostFile', // only reached through its interface
      'Mutation',
      'Problem',
      'Query',
      'Step',
      'StepState',
    ]);
    expect(publicSchema).toContain('cancelStep');
    expect(publicSchema).not.toContain('claimStep');
    expect(publicSchema).not.toMatch(/@|join__|_entities|_service|federation/);
  });
});
