import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: { '@shared': path.resolve(__dirname, 'shared/src') },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Base MySQL unique partagée : exécution séquentielle des fichiers.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});