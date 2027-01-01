import { CodegenConfig } from '@graphql-codegen/cli';

const UI = '../../../apps/soccer-stats/ui/src';
// Test-only documents (e.g. queries against a bare InMemoryCache)
// aren't app operations and needn't match the API schema.
const NOT_TESTS = [`!${UI}/**/*.spec.ts`, `!${UI}/**/*.spec.tsx`];

const config: CodegenConfig = {
  // What the gateway serves: the stats and video APIs in one
  schema: '../../../apps/soccer-stats/gateway/public.graphql',
  ignoreNoDocuments: true,
  generates: {
    // The API schema, so UI tests can validate operation variables built at
    // runtime (e.g. outbox actions) against it.
    './src/generated/schema.introspection.json': {
      plugins: ['introspection'],
      config: { minify: true },
    },
    './src/generated/': {
      preset: 'client',
      documents: [
        `${UI}/**/*.{ts,tsx}`,
        `!${UI}/**/film/**/*.{ts,tsx}`,
        ...NOT_TESTS,
      ],
      config: {
        // Use the default DocumentNode mode for Apollo Client compatibility
        // This generates proper TypedDocumentNode objects that work with Apollo Client
      },
    },
    // Apart, because a file like this one holds the text of every operation, and
    // the live app, which has no film, loads the one above.
    './src/generated/film/': {
      preset: 'client',
      presetConfig: { fragmentMasking: false },
      config: { enumsAsTypes: true },
      documents: [`${UI}/**/film/**/*.{ts,tsx}`, ...NOT_TESTS],
    },
  },
  hooks: {
    afterOneFileWrite: ['prettier --write'],
  },
};

export default config;
