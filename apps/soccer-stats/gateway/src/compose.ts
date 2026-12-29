import {
  composeServices,
  compositionHasErrors,
} from '@theguild/federation-composition';
import {
  buildSchema,
  GraphQLNamedType,
  GraphQLSchema,
  isInterfaceType,
  parse,
  printSchema,
} from 'graphql';

interface Subgraph {
  name: string;
  url: string;
  sdl: string;
}

/**
 * Joins the subgraphs into the schema the gateway runs on, and the one its
 * clients see. Throws with everything the subgraphs disagree about.
 */
export function compose(subgraphs: Subgraph[]): {
  supergraph: string;
  publicSchema: string;
} {
  const result = composeServices(
    subgraphs.map(({ name, url, sdl }) => ({
      name,
      url,
      typeDefs: parse(sdl),
    })),
  );
  if (compositionHasErrors(result)) {
    const names = subgraphs.map(({ name }) => name).join(', ');
    const errors = result.errors.map(({ message }) => `- ${message}`);
    throw new Error([`Cannot compose ${names}:`, ...errors].join('\n'));
  }
  return {
    supergraph: result.supergraphSdl,
    publicSchema: printSchema(
      withoutUnusedTypes(buildSchema(result.publicSdl)),
    ),
  };
}

/** Composing removes an @inaccessible field, but not the types only it used. */
function withoutUnusedTypes(schema: GraphQLSchema): GraphQLSchema {
  const { query, mutation, subscription, directives } = schema.toConfig();
  let types: readonly GraphQLNamedType[] = [];
  for (;;) {
    // A schema finds every type its fields use, but not an interface's
    // implementations, which can use further interfaces
    const used = new GraphQLSchema({
      query,
      mutation,
      subscription,
      directives,
      types,
    });
    types = Object.values(used.getTypeMap())
      .filter(isInterfaceType)
      .flatMap((type) => schema.getPossibleTypes(type));
    if (types.every(({ name }) => used.getType(name))) return used;
  }
}
