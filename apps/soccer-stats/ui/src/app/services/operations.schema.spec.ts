import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  buildASTSchema,
  Kind,
  NoUnusedFragmentsRule,
  parse,
  Source,
  specifiedRules,
  validate,
} from 'graphql';
import { describe, expect, it } from 'vitest';

const PROJECT = join(__dirname, '../../..');
// Not one that is commented out
const GRAPHQL =
  /(?<!\/\/.*)\b(?:graphql\(\s*(?:\/\*.*?\*\/\s*)?|gql)`([^`]*)`/g;

/** Film screens live in folders of this name and load only with VITE_FILM. */
const FILM = /(^|\/)film\//;

const sources = readdirSync(join(PROJECT, 'src'), { recursive: true })
  .map((file) => String(file).replaceAll('\\', '/'))
  .filter((file) => /\.tsx?$/.test(file) && !/\.spec\.tsx?$/.test(file));

/** What is wrong with the operations in these files, by this schema. */
function problems(schemaFile: string, files: string[]): string[] {
  const definitions = files.flatMap((file) => {
    const code = readFileSync(join(PROJECT, 'src', file), 'utf8');
    return [...code.matchAll(GRAPHQL)].flatMap(
      ([, text]) => parse(new Source(text, file)).definitions,
    );
  });
  // So that the search can't quietly find nothing
  expect(definitions.length).toBeGreaterThan(50);

  const schema = buildASTSchema(
    parse(readFileSync(join(PROJECT, '..', schemaFile), 'utf8')),
    // The stats API's file uses federation directives it does not define
    { assumeValidSDL: true },
  );
  // Fragments are used across files
  return validate(
    schema,
    { kind: Kind.DOCUMENT, definitions },
    specifiedRules.filter((rule) => rule !== NoUnusedFragmentsRule),
    { maxErrors: Infinity },
  ).map(({ message, source, nodes }) => {
    const file = source?.name ?? nodes?.[0]?.loc?.source.name;
    return `${file}: ${message}`;
  });
}

describe('GraphQL operations', () => {
  it('every operation in the UI is valid against public.graphql', () => {
    expect(problems('gateway/public.graphql', sources)).toEqual([]);
  });

  // The live app talks to the stats API directly
  it("every operation outside film is valid against the stats API's own schema", () => {
    const always = sources.filter((file) => !FILM.test(file));
    expect(problems('api/schema.graphql', always)).toEqual([]);
  });
});
