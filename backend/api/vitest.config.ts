import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Une seule base PostgreSQL partagée : fichiers de test exécutés l'un après l'autre.
    fileParallelism: false,
    globalSetup: ['test/global-setup.ts'],
    // Vraie base et vrai SMTP (Docker) : plus lents quand les autres paquets testent en parallèle.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
