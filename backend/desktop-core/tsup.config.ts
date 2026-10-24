import { defineConfig } from 'tsup';

export default defineConfig((options) => ({
  entry: {
    main: 'src/index.ts',
    preload: 'src/preload/index.ts',
  },
  format: ['cjs'],
  outExtension: () => ({ js: '.cjs' }),
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // Démarrage plus rapide en production ; code lisible en développement.
  minify: !options.watch,
  // `shared` est inclus dans le bundle ; Electron et le module natif restent externes.
  noExternal: [/^@app\//, 'zod'],
  external: ['electron', 'better-sqlite3'],
}));
