// Copie les polices (OFL) depuis les paquets Fontsource vers frontend/design-system/fonts/
// et génère frontend/design-system/fonts.css. Les fichiers produits sont versionnés :
// l'application ne fait aucune requête réseau pour ses polices.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const designSystem = join(root, 'frontend', 'design-system');
const outDir = join(designSystem, 'fonts');
const require = createRequire(join(root, 'package.json'));

const families = [
  { pkg: '@fontsource/bricolage-grotesque', weights: [600, 700] },
  { pkg: '@fontsource/manrope', weights: [400, 500, 600, 700] },
  { pkg: '@fontsource/jetbrains-mono', weights: [500] },
];
// latin : français et anglais ; latin-ext : pular, malinké, soussou (ɓ, ɗ, ŋ, ƴ…).
const subsets = new Set(['latin', 'latin-ext']);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const blocks = [];
for (const { pkg, weights } of families) {
  const pkgDir = dirname(require.resolve(`${pkg}/package.json`));
  copyFileSync(join(pkgDir, 'LICENSE'), join(outDir, `${pkg.split('/')[1]}-LICENSE.txt`));
  for (const weight of weights) {
    const css = readFileSync(join(pkgDir, `${weight}.css`), 'utf8');
    for (const match of css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)) {
      const [, label = '', body = ''] = match;
      const subset = label.replace(/^.*?-(latin(?:-ext)?)-\d+-normal$/, '$1');
      if (!subsets.has(subset) || !label.endsWith('-normal')) continue;
      const file = body.match(/url\(\.\/files\/([\w-]+\.woff2)\)/)?.[1];
      if (!file) throw new Error(`woff2 introuvable pour ${label}`);
      copyFileSync(join(pkgDir, 'files', file), join(outDir, file));
      const declarations = body
        .split(';')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('src'))
        .map((line) => `  ${line};`);
      blocks.push(
        `/* ${label} */\n@font-face {\n${declarations.join('\n')}\n  src: url('./fonts/${file}') format('woff2');\n}`,
      );
    }
  }
}

if (blocks.length === 0) throw new Error('Aucune police trouvée');
writeFileSync(
  join(designSystem, 'fonts.css'),
  `/* Généré par scripts/sync-fonts.mjs — ne pas modifier à la main. Polices OFL, embarquées localement. */\n\n${blocks.join('\n\n')}\n`,
);
console.log(`${blocks.length} déclarations @font-face générées dans fonts.css`);
