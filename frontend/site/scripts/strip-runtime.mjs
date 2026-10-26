// Retire des pages construites (`out/`) le moteur JavaScript de Next.js et de React : le site est
// en HTML et CSS, l'interactivité vient des îlots (`/islands/*.js`). Voir DECISIONS (2026-10-26).
// Échoue si une page charge encore un script de Next.js.
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../out/', import.meta.url));

/**
 * Fichiers de `dir`. Les charges utiles de la navigation côté client (`index.txt`, `__next.*`,
 * fichiers ou dossiers) sont supprimées au passage : plus rien ne les lit.
 */
function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === 'index.txt' || name.startsWith('__next.')) rmSync(path, { recursive: true });
    else if (statSync(path).isDirectory()) walk(path, files);
    else files.push(path);
  }
  return files;
}

const patterns = [
  // Scripts du moteur (dont les polyfills `nomodule`) et leur préchargement.
  /<script\b[^>]*\bsrc="\/_next\/[^"]*"[^>]*><\/script>/g,
  /<link\b[^>]*\brel="preload"[^>]*\bas="script"[^>]*\/?>/g,
  // Données de rendu du serveur (`self.__next_f`) et chargeur Turbopack.
  /<script>\(?self\.__next_f[\s\S]*?<\/script>/g,
  /<script id="_R_">[\s\S]*?<\/script>/g,
];

let pages = 0;
const leftovers = [];
for (const file of walk(out)) {
  const name = file.slice(out.length).split(sep).join('/');
  if (!name.endsWith('.html')) continue;
  let html = readFileSync(file, 'utf8');
  for (const pattern of patterns) html = html.replace(pattern, '');
  if (/\/_next\/static\/[^"]*\.js|__next_f|TURBOPACK/.test(html)) leftovers.push(name);
  writeFileSync(file, html);
  pages += 1;
}
if (leftovers.length > 0) {
  console.error(`Moteur Next.js encore présent dans : ${leftovers.join(', ')}`);
  process.exit(1);
}
console.log(`${pages} pages sans moteur JavaScript.`);
