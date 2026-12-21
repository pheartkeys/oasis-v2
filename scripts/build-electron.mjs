import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const rootDir = process.cwd();
const outDir = path.resolve(rootDir, 'dist-electron');
fs.mkdirSync(outDir, { recursive: true });

const workspaceAliasPlugin = {
  name: 'oasis-workspace-aliases',
  setup(b) {
    b.onResolve({ filter: /^@oasis\/shared$/ }, () => ({
      path: path.resolve(rootDir, 'packages/shared/src/index.ts'),
    }));
    b.onResolve({ filter: /^@oasis\/shared\// }, (args) => ({
      path: path.resolve(rootDir, 'packages/shared/src', args.path.slice('@oasis/shared/'.length)),
    }));
    b.onResolve({ filter: /^@oasis\/companion-relay$/ }, () => ({
      path: path.resolve(rootDir, 'apps/companion-relay/src/index.ts'),
    }));
  },
};

await Promise.all([
  build({
    entryPoints: [path.resolve(rootDir, 'apps/desktop-electron/src/main.ts')],
    outfile: path.join(outDir, 'main.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    plugins: [workspaceAliasPlugin],
    banner: {
      js: "import { createRequire as __oasisCreateRequire } from 'node:module'; globalThis.require = __oasisCreateRequire(import.meta.url);",
    },
    external: ['electron', 'node:sqlite', 'bufferutil', 'utf-8-validate'],
    sourcemap: true,
  }),
  build({
    entryPoints: [path.resolve(rootDir, 'apps/desktop-electron/src/preload.ts')],
    outfile: path.join(outDir, 'preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    sourcemap: true,
  }),
]);

console.log('Built dist-electron/main.mjs and dist-electron/preload.cjs');
