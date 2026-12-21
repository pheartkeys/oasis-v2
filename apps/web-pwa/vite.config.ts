import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const appDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@oasis/shared': path.resolve(appDir, '../../packages/shared/src'),
      '@oasis/companion-relay': path.resolve(appDir, '../companion-relay/src'),
    },
  },
  worker: {
    format: 'es',
  },
  build: {
    outDir: path.resolve(appDir, '../../dist'),
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
