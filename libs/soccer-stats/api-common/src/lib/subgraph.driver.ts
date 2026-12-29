import {
  ApolloFederationDriver,
  ApolloFederationDriverConfig,
} from '@nestjs/apollo';
import { Injectable } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import { GraphQLFederationFactory } from '@nestjs/graphql';
import { buildSubgraphSchema } from '@apollo/subgraph';
import { GraphQLError, GraphQLSchema } from 'graphql';

export interface SubgraphDriverConfig extends ApolloFederationDriverConfig {
  /** Whether to answer `_service` and `_entities`, which only a gateway needs. */
  federationEnabled: boolean;
}

/**
 * ApolloFederationDriver that can refuse what only a gateway needs, and with
 * three things put right:
 * - It fails to start with the @apollo/subgraph we have, which takes a list of
 *   modules, where @nestjs/graphql 13 passes a single one. (Version 14 passes a
 *   list; older versions of @apollo/subgraph depend on code under the Elastic
 *   License.)
 * - One bad request to `_entities` could stop the API: see separateLookups.
 * - It left websockets open when it stopped, which ApolloDriver does not.
 */
@Injectable()
export class SubgraphDriver extends ApolloFederationDriver {
  constructor(
    private readonly schemaFactory: GraphQLFederationFactory,
    modulesContainer: ModulesContainer,
  ) {
    super(schemaFactory, modulesContainer);
  }

  override async generateSchema(options: SubgraphDriverConfig) {
    const schema = await this.schemaFactory.generateSchema(options, (module) =>
      buildSubgraphSchema([module]),
    );
    if (options.federationEnabled) separateLookups(schema);
    else refuseFederation(schema);
    return schema;
  }

  override async stop() {
    await this['_subscriptionService']?.stop();
    await super.stop();
  }
}

/**
 * Leaves the schema as it is, but answers `_service` and `_entities` with an
 * error. Neither may be null, so GraphQL stops at the first one it meets.
 */
function refuseFederation(schema: GraphQLSchema) {
  const fields = schema.getQueryType()?.getFields();
  for (const name of ['_service', '_entities']) {
    const field = fields?.[name];
    if (!field) throw new Error(`The schema has no ${name}`);

    field.resolve = () => {
      throw new GraphQLError('Federation is turned off on this server', {
        extensions: { code: 'FEDERATION_DISABLED' },
      });
    };
  }
}

/**
 * Makes `_entities` look up each entity in a call of its own.
 *
 * @apollo/subgraph starts the lookups one by one, and throws at the first that
 * it can't start, such as one of an unknown type. Then nothing waits for those
 * already started, and if one of them fails, Node stops the whole API. A
 * separate async call can only fail as a promise, which GraphQL waits for, so
 * it gives an error for that entity alone.
 */
function separateLookups(schema: GraphQLSchema) {
  const field = schema.getQueryType()?.getFields()['_entities'];
  const lookUp = field?.resolve;
  if (!lookUp) throw new Error('The schema has no entities to look up');

  field.resolve = (source, { representations }, context, info) =>
    representations.map(async (representation: unknown) => {
      const [entity] = (await lookUp(
        source,
        { representations: [representation] },
        context,
        info,
      )) as unknown[];
      return entity;
    });
}
