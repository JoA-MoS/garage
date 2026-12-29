import { DefinitionNode, parse, print } from 'graphql';

import type { StatsApi } from './api-under-test';
import { request } from './request';

const nameOf = (definition: DefinitionNode) =>
  'name' in definition ? (definition.name?.value ?? '') : '';

/** Same text for the same schema: neither layout nor order counts. */
export function normalize(schema: string): string {
  // The API lists types in the order in which its code happens to load
  const definitions = [...parse(schema).definitions].sort((a, b) =>
    nameOf(a).localeCompare(nameOf(b), 'en'),
  );
  return definitions.map((definition) => print(definition)).join('\n\n');
}

/** The schema with its federation directives, as a gateway needs it. */
export async function servedSchema(api: StatsApi): Promise<string> {
  const { data } = await request(api, '{ _service { sdl } }');
  return normalize(data._service.sdl);
}
