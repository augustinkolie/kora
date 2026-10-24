// Échoue si une couleur en dur apparaît dans le TS, TSX, SVG ou HTML du frontend (§9.2).
// Le CSS est contrôlé par Stylelint ; seul tokens.css contient des couleurs.
import { findViolations, listFiles, report } from './lib/scan.mjs';

const files = listFiles(['frontend'], ['.ts', '.tsx', '.svg', '.html']);
// #abc, #aabbcc, #aabbccdd (hors ancres « #/route » et identifiants) ; rgb()/hsl()/… ; couleurs nommées
// dans les attributs SVG fill/stroke.
const pattern =
  /(?<![\w&/])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b(?![\w-])|\b(?:rgba?|hsla?|hwb|oklch|oklab)\(|\b(?:fill|stroke)=["'](?!none|currentColor|url\()[a-z]+["']/i;
report('Aucune couleur en dur', findViolations(files, pattern), files.length);
