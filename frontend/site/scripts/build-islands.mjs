// Compile les scripts autonomes des pages (`islands/*.ts`) dans `public/islands/` : modules ES
// minifiés, sans dépendance. L'adresse de l'API est celle de la construction du site.
import { build } from 'esbuild';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../islands/', import.meta.url));
const entries = readdirSync(dir)
  .filter((name) => name.endsWith('.ts') && name !== 'dom.ts')
  .map((name) => `${dir}${name}`);

const result = await build({
  entryPoints: entries,
  outdir: fileURLToPath(new URL('../public/islands/', import.meta.url)),
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2020',
  splitting: true,
  metafile: true,
  legalComments: 'none',
  define: {
    'process.env.NEXT_PUBLIC_API_URL': JSON.stringify(process.env.NEXT_PUBLIC_API_URL ?? ''),
  },
  logLevel: 'warning',
});
for (const [file, output] of Object.entries(result.metafile.outputs)) {
  console.log(`${file.replace(/^.*public\//, '')} : ${(output.bytes / 1024).toFixed(1)} Ko`);
}
