import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Une seule base PostgreSQL partagée : fichiers de test exécutés l'un après l'autre.
    fileParallelism: false,
    globalSetup: ['test/global-setup.ts'],
  },
});
