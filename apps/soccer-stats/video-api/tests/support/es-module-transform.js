/**
 * Turns packages that are only published as ES modules into what Jest can load.
 * Not with ts-jest, which has one configuration for all the files of a project.
 */
const { ModuleKind, ScriptTarget, transpileModule } = require('typescript');

const compilerOptions = {
  module: ModuleKind.CommonJS,
  target: ScriptTarget.ES2022,
  esModuleInterop: true,
};

module.exports = {
  process: (source) => ({
    code: transpileModule(source, { compilerOptions }).outputText,
  }),
};
