import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const sources = {
  asf: readFileSync('src/utils/asf.ts', 'utf8'),
  autocomplete: readFileSync('src/utils/autocomplete.ts', 'utf8'),
  bots: readFileSync('src/utils/bots.ts', 'utf8'),
  commandFactory: readFileSync('src/utils/commandFactory.ts', 'utf8'),
  config: readFileSync('src/utils/config.ts', 'utf8'),
  confirmation: readFileSync('src/utils/confirmation.ts', 'utf8'),
  interactions: readFileSync('src/utils/interactions.ts', 'utf8'),
  load: readFileSync('src/commands/load.ts', 'utf8'),
  oa: readFileSync('src/commands/oa.ts', 'utf8'),
  owns: readFileSync('src/commands/owns.ts', 'utf8'),
  printing: readFileSync('src/utils/printing.ts', 'utf8'),
  registration: readFileSync('src/utils/registration.ts', 'utf8'),
  transfer: readFileSync('src/commands/transfer.ts', 'utf8'),
  ws: readFileSync('src/utils/ws.ts', 'utf8'),
};

// Evaluate the real module with explicit boundary replacements: no config,
// credentials, Discord client, network connection, or real timer is loaded.
export const loadModule = (
  file: keyof typeof sources,
  mocks: Record<string, unknown>,
  globals: Record<string, unknown> = {},
): unknown => {
  const exports = {};
  const { outputText } = ts.transpileModule(sources[file], {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ESNext,
    },
  });
  // eslint-disable-next-line sonarjs/code-eval -- Only fixed local source files above are evaluated, with all external boundaries mocked.
  runInNewContext(outputText, {
    Array,
    exports,
    Promise,
    require: (id: string) => {
      assert.ok(Object.hasOwn(mocks, id), `Unexpected import: ${id}`);
      return mocks[id];
    },
    ...globals,
  });
  return exports;
};
