// Construit la page de partage dans dist/ (embarquée par desktop-core). Squelette : la page réelle
// arrive en Phase 11. Les tokens du design system sont copiés pour garder la même charte.
import { copyFileSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(join(here, 'src'), dist, { recursive: true });
copyFileSync(join(here, '..', 'design-system', 'tokens.css'), join(dist, 'tokens.css'));
console.log('share-page construite dans dist/');
