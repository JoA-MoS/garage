import { ApolloFederationDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { Injectable } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import { GraphQLFederationFactory } from '@nestjs/graphql';
import { buildSubgraphSchema } from '@apollo/subgraph';

/**
 * ApolloFederationDriver for the @apollo/subgraph we have. That one takes a
 * list of modules, where @nestjs/graphql 13 passes a single one and fails to
 * start. (Version 14 passes a list, so this can go when we upgrade; older
 * versions of @apollo/subgraph depend on code under the Elastic License.)
 */
@Injectable()
export class SubgraphDriver extends ApolloFederationDriver {
  constructor(
    private readonly schemaFactory: GraphQLFederationFactory,
    modulesContainer: ModulesContainer,
  ) {
    super(schemaFactory, modulesContainer);
  }

  override generateSchema(options: ApolloDriverConfig) {
    return this.schemaFactory.generateSchema(options, (module) =>
      buildSubgraphSchema([module]),
    );
  }
}
