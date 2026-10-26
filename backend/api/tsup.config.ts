import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // `@app/shared` est du TypeScript source : intégré au paquet produit.
  noExternal: ['@app/shared'],
});
