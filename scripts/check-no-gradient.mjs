// Échoue si le mot « gradient » apparaît dans le code affiché (§9.1) : CSS, TS, TSX, SVG, HTML
// de frontend/ et shared/. Couvre linear/radial/conic-gradient, <linearGradient>, createLinearGradient…
import { findViolations, listFiles, report } from './lib/scan.mjs';

const files = listFiles(['frontend', 'shared'], ['.css', '.ts', '.tsx', '.svg', '.html']);
report('Aucun dégradé', findViolations(files, /gradient/i), files.length);
