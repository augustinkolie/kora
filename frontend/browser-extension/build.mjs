// Construit l'extension dans dist/chromium (Chrome, Edge) et dist/firefox : scripts compilés par
// esbuild, manifeste et textes (`_locales`) générés depuis brand.ts, charte du design system copiée.
// `node build.mjs --test` ajoute dist/chromium-test : autorisation « tous les sites » déjà accordée
// (tests de bout en bout du bouton sur les vidéos, voir DECISIONS 2026-10-27).
import { build } from 'esbuild';
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brand } from '../../shared/src/brand.ts';
import { en, fr } from './src/messages.ts';
import { tokensForShadow } from './src/shadow-tokens.ts';

const here = dirname(fileURLToPath(import.meta.url));
const designSystem = join(here, '..', 'design-system');
const { version } = JSON.parse(
  readFileSync(join(here, '..', '..', 'backend', 'desktop-core', 'package.json'), 'utf8'),
);

/** Styles du bouton sur les vidéos : tokens transposés sur `:host`, puis overlay.css. */
const overlayStyles = {
  name: 'overlay-styles',
  setup(context) {
    context.onResolve({ filter: /^overlay-styles$/ }, () => ({
      path: 'overlay-styles',
      namespace: 'overlay-styles',
    }));
    context.onLoad({ filter: /.*/, namespace: 'overlay-styles' }, () => ({
      contents:
        tokensForShadow(readFileSync(join(designSystem, 'tokens.css'), 'utf8')) +
        readFileSync(join(here, 'src', 'overlay.css'), 'utf8'),
      loader: 'text',
    }));
  },
};

/** Manifest V3 ; Firefox : arrière-plan en `scripts` et identifiant Gecko. */
function manifest(browser, test) {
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
    // Aucune permission sur les sites par défaut : la page est lue seulement quand l'utilisateur
    // ouvre le popup (activeTab) ; seule l'application locale est joignable.
    permissions: ['activeTab', 'scripting', 'contextMenus', 'storage'],
    host_permissions: test ? ['http://127.0.0.1/*', '<all_urls>'] : ['http://127.0.0.1/*'],
    // Bouton sur les vidéos : autorisation demandée seulement si l'utilisateur l'active.
    optional_host_permissions: ['<all_urls>'],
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

const targets = [
  ['chromium', 'chromium', false],
  ['firefox', 'firefox', false],
  ...(process.argv.includes('--test') ? [['chromium-test', 'chromium', true]] : []),
];

for (const [name, browser, test] of targets) {
  const dir = join(here, 'dist', name);
  const target = browser === 'firefox' ? 'firefox128' : 'chrome120';
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const common = { outdir: dir, bundle: true, target, minify: true, legalComments: 'none' };
  await build({
    ...common,
    entryPoints: [join(here, 'src', 'background.ts'), join(here, 'src', 'popup.ts')],
    format: 'esm',
    logLevel: 'warning',
  });
  // Script de contenu : script classique (les scripts enregistrés ne sont pas des modules).
  await build({
    ...common,
    entryPoints: [join(here, 'src', 'overlay.ts')],
    format: 'iife',
    logLevel: 'warning',
    plugins: [overlayStyles],
  });
  writeFileSync(
    join(dir, 'manifest.json'),
    `${JSON.stringify(manifest(browser, test), null, 2)}\n`,
  );
  locales(dir);
  for (const file of ['popup.html', 'popup.css', 'icon.png']) {
    copyFileSync(join(here, 'src', file), join(dir, file));
  }
  for (const file of ['tokens.css', 'base.css', 'fonts.css']) {
    copyFileSync(join(designSystem, file), join(dir, file));
  }
  // Polices du design system (fichiers locaux : aucune ressource distante).
  cpSync(join(designSystem, 'fonts'), join(dir, 'fonts'), { recursive: true });
  console.log(`Extension construite : dist/${name}`);
}
