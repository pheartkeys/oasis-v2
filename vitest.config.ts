import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@oasis/shared': path.resolve(rootDir, 'packages/shared/src'),
      '@oasis/companion-relay': path.resolve(rootDir, 'apps/companion-relay/src'),
      '@oasis/cloud-worker': path.resolve(rootDir, 'apps/cloud-worker/src'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    globals: false,
    fileParallelism: false,
  },
});
