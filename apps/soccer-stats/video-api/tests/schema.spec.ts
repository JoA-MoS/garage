import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { composeServices } from '@theguild/federation-composition';
import { buildSchema, GraphQLSchema, parse } from 'graphql';

import { normalize } from './support/stats-api';
import { startVideoApi } from './support/video-api';

const read = (file: string) =>
  readFileSync(join(__dirname, '..', file), 'utf8');

describe('the schema', () => {
  it('the schema file is current', async () => {
    const api = await startVideoApi();
    try {
      const { _service } = await api.graphql('{ _service { sdl } }', {});

      // Out of date? Run `pnpm nx schema:export soccer-stats-video-api`
      expect(normalize(read('schema.graphql'))).toBe(normalize(_service.sdl));
    } finally {
      await api.stop();
    }
  }, 120_000);

  // As the gateway does, whose own compose() can't be used here: the gateway
  // is to read this API's schema, so the two projects would need each other
  describe('joined with the one of stats', () => {
    const subgraph = (name: string, file: string) => ({
      name,
      url: `http://${name}.invalid/api/graphql`,
      typeDefs: parse(read(file)),
    });
    const join = (...subgraphs: ReturnType<typeof subgraph>[]) => {
      const { errors, publicSdl } = composeServices(subgraphs);
      expect(errors ?? []).toEqual([]);
      return buildSchema(publicSdl ?? '');
    };
    const namesIn = (schema: GraphQLSchema) =>
      Object.keys(schema.getTypeMap()).sort();
    const stats = subgraph('stats', '../api/schema.graphql');
    const video = subgraph('video', 'schema.graphql');

    it("shows people none of the worker's mutations", () => {
      const schema = join(video);

      expect(
        Object.keys(schema.getMutationType()?.getFields() ?? {}).sort(),
      ).toEqual([
        'answerQuestion',
        'askAgain',
        'cancelRun',
        'createVideo',
        'deleteVenue',
        'deleteVideo',
        'rerunFrom',
        'saveSettings',
        'saveVenue',
        'startRun',
      ]);
    });

    it('shows people no type that only the worker uses', () => {
      // With stats, for only its operations lead to a Game
      const schema = join(stats, video);

      // A schema made anew from the operations has only what they use
      const { query, mutation, subscription, directives } = schema.toConfig();
      const used = new GraphQLSchema({
        query,
        mutation,
        subscription,
        directives,
      });
      expect(namesIn(schema)).toEqual(namesIn(used));
    });

    it('works, and changes nothing that stats offers', () => {
      const both = join(stats, video);

      expect(namesIn(both)).toEqual(
        [...new Set([...namesIn(join(stats)), ...namesIn(join(video))])].sort(),
      );
    });
  });

  it("adds film to the stats API's games, and claims nothing else of them", () => {
    const schema = read('schema.graphql');

    expect(schema).toMatch(/^union _Entity = Game$/m);
    const [, fields] = /^type Game @key\(fields: "id"\) \{(.*?)^\}/ms.exec(
      schema,
    ) as RegExpExecArray;
    expect(fields.replace(/"""[^]*?"""/g, '').split(/\s*\n\s*/)).toEqual([
      '',
      'id: ID!',
      // Nullable, or an error in it would take the whole game with it
      'videos: [Video!]',
      '',
    ]);
    expect(schema).toMatch(
      /^type Subscription \{[^{}]*?runUpdated\(runId: ID!\): Run!\n\}/m,
    );
  });

  it('lets a gateway look up nothing private', () => {
    // An entity can be asked for by its id, past the guards of the queries
    for (const type of [
      'Video',
      'VideoSettings',
      'Run',
      'RunStep',
      'Question',
    ]) {
      expect(read('schema.graphql')).toMatch(
        new RegExp(`^type ${type} \\{$`, 'm'),
      );
    }
  });
});
