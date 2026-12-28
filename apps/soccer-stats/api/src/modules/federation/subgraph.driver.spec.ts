import { ApolloFederationDriver } from '@nestjs/apollo';
import { ModulesContainer } from '@nestjs/core';
import { GraphQLFederationFactory } from '@nestjs/graphql';
import { graphql, parse } from 'graphql';

import { SubgraphDriver } from './subgraph.driver';

const TYPE_DEFS = parse(`
  extend schema @link(
    url: "https://specs.apollo.dev/federation/v2.3", import: ["@key"]
  )
  type Query { ok: Boolean }
  type Good @key(fields: "id") { id: ID! }
  type Rejects @key(fields: "id") { id: ID! }
  type Throws @key(fields: "id") { id: ID! }
  type Plain @key(fields: "id") { id: ID! }
`);

const RESOLVERS = {
  Good: { __resolveReference: ({ id }: { id: string }) => ({ id }) },
  Rejects: { __resolveReference: () => Promise.reject(new Error('rejected')) },
  Throws: {
    __resolveReference: () => {
      throw new Error('thrown');
    },
  },
};

describe('SubgraphDriver', () => {
  // As @nestjs/graphql does: one module, not a list
  const factory = {
    generateSchema: async (
      _options: unknown,
      build: (module: object) => unknown,
    ) => build({ typeDefs: TYPE_DEFS, resolvers: RESOLVERS }),
  } as unknown as GraphQLFederationFactory;
  const createDriver = () =>
    new SubgraphDriver(factory, new ModulesContainer());

  it('lets no lookup affect the others, however it fails', async () => {
    const answer = await graphql({
      schema: await createDriver().generateSchema({}),
      source: `query ($representations: [_Any!]!) {
        _entities(representations: $representations) { __typename }
      }`,
      variableValues: {
        representations: ['Good', 'Rejects', 'Throws', 'Nope', 'Plain'].map(
          (__typename) => ({ __typename, id: '1' }),
        ),
      },
    });

    expect(answer.data).toEqual({
      _entities: [
        { __typename: 'Good' },
        null,
        null,
        null,
        { __typename: 'Plain' },
      ],
    });
    expect(answer.errors?.map(({ path }) => path?.[1]).sort()).toEqual([
      1, 2, 3,
    ]);
  });

  it('closes the websockets when it stops', async () => {
    const driver = createDriver();
    const stop = jest.fn();
    // Where the driver keeps it once it has started
    Object.assign(driver, { _subscriptionService: { stop } });
    const stopServer = jest
      .spyOn(ApolloFederationDriver.prototype, 'stop')
      .mockResolvedValue();

    await driver.stop();

    expect(stop).toHaveBeenCalledTimes(1);
    expect(stopServer).toHaveBeenCalledTimes(1);
    stopServer.mockRestore();
  });
});
