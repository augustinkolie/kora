// Parcours des fichiers source pour les contrôles du design system.
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../..', import.meta.url));

// Fichiers construits (dont le site Next.js : .next, out) et rapports : jamais contrôlés.
const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'release',
  '.vite',
  'fonts',
  'test-results',
  '.next',
  'out',
  '.lighthouse',
]);

/** Liste les fichiers de `dirs` (relatifs à la racine) ayant une des `extensions`. */
export function listFiles(dirs, extensions) {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) walk(join(dir, entry.name));
      } else if (extensions.includes(extname(entry.name))) {
        files.push(join(dir, entry.name));
      }
    }
  };
  for (const dir of dirs) walk(join(root, dir));
  return files;
}

/** Cherche `pattern` ligne par ligne ; renvoie les violations « fichier:ligne: extrait ». */
export function findViolations(files, pattern, { allow = () => false } = {}) {
  const violations = [];
  for (const file of files) {
    const rel = relative(root, file).split(sep).join('/');
    if (allow(rel)) continue;
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .forEach((line, index) => {
        if (pattern.test(line))
          violations.push(`${rel}:${index + 1}: ${line.trim().slice(0, 120)}`);
      });
  }
  return violations;
}

export function report(name, violations, scanned) {
  if (violations.length > 0) {
    console.error(`✗ ${name} : ${violations.length} violation(s)\n`);
    for (const violation of violations) console.error(`  ${violation}`);
    process.exit(1);
  }
  console.log(`✓ ${name} : ${scanned} fichiers vérifiés, aucune violation.`);
}
