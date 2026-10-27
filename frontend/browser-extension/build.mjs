// Construit l'extension dans dist/chromium (Chrome, Edge) et dist/firefox : scripts compilés par
// esbuild, manifeste et textes (`_locales`) générés depuis brand.ts, charte du design system copiée.
import { build } from 'esbuild';
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brand } from '../../shared/src/brand.ts';
import { en, fr } from './src/messages.ts';

const here = dirname(fileURLToPath(import.meta.url));
const designSystem = join(here, '..', 'design-system');
const { version } = JSON.parse(
  readFileSync(join(here, '..', '..', 'backend', 'desktop-core', 'package.json'), 'utf8'),
);

/** Manifest V3 ; Firefox : arrière-plan en `scripts` et identifiant Gecko. */
function manifest(browser) {
  return {
    manifest_version: 3,
    name: brand.productName,
    description: '__MSG_description__',
    default_locale: 'fr',
    version,
    icons: { 16: 'icon.png', 32: 'icon.png', 48: 'icon.png', 128: 'icon.png' },
    action: {
      default_popup: 'popup.html',
      default_title: '__MSG_actionTitle__',
      default_icon: 'icon.png',
    },
    background:
      browser === 'firefox'
        ? { scripts: ['background.js'], type: 'module' }
        : { service_worker: 'background.js', type: 'module' },
    // Aucune permission sur les sites : la page est lue seulement quand l'utilisateur ouvre le
    // popup (activeTab) ; seule l'application locale est joignable.
    permissions: ['activeTab', 'scripting', 'contextMenus', 'storage'],
    host_permissions: ['http://127.0.0.1/*'],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: { id: `extension@${brand.id}`, strict_min_version: '128.0' },
          },
        }
      : { minimum_chrome_version: '120' }),
  };
}

/** `_locales/<langue>/messages.json`, `{name}` remplacé par le nom du produit. */
function locales(dir) {
  for (const [lang, messages] of Object.entries({ fr, en })) {
    const out = Object.fromEntries(
      Object.entries(messages).map(([key, text]) => [
        key,
        { message: text.replaceAll('{name}', brand.productName) },
      ]),
    );
    mkdirSync(join(dir, '_locales', lang), { recursive: true });
    writeFileSync(
      join(dir, '_locales', lang, 'messages.json'),
      `${JSON.stringify(out, null, 2)}\n`,
    );
  }
}

for (const browser of ['chromium', 'firefox']) {
  const dir = join(here, 'dist', browser);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  await build({
    entryPoints: [join(here, 'src', 'background.ts'), join(here, 'src', 'popup.ts')],
    outdir: dir,
    bundle: true,
    format: 'esm',
    target: browser === 'firefox' ? 'firefox128' : 'chrome120',
    minify: true,
    legalComments: 'none',
    logLevel: 'warning',
  });
  writeFileSync(join(dir, 'manifest.json'), `${JSON.stringify(manifest(browser), null, 2)}\n`);
  locales(dir);
  for (const file of ['popup.html', 'popup.css', 'icon.png']) {
    copyFileSync(join(here, 'src', file), join(dir, file));
  }
  for (const file of ['tokens.css', 'base.css', 'fonts.css']) {
    copyFileSync(join(designSystem, file), join(dir, file));
  }
  // Polices du design system (fichiers locaux : aucune ressource distante).
  cpSync(join(designSystem, 'fonts'), join(dir, 'fonts'), { recursive: true });
  console.log(`Extension construite : dist/${browser}`);
}
