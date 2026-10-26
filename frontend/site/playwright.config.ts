import { defineConfig } from '@playwright/test';

/** Site construit par `build:e2e`, servi en local ; serveur de licences lancé par les tests. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:3410', trace: 'retain-on-failure', locale: 'fr-FR' },
});
