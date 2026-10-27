// Configuration electron-builder. Le nom et l'identifiant viennent de shared/src/brand.ts
// (importé directement : Node exécute le TypeScript sans étape de compilation).
import { brand } from '../../shared/src/brand.ts';

/** @type {import('electron-builder').Configuration} */
const config = {
  appId: brand.appId,
  productName: brand.productName,
  executableName: brand.id,
  artifactName: `${brand.id}-\${version}-\${os}-\${arch}.\${ext}`,
  directories: {
    output: 'release',
    buildResources: 'resources/build',
  },
  extraMetadata: {
    name: brand.id,
    productName: brand.productName,
  },
  files: [
    'dist/**/*',
    '!dist/**/*.map',
    'package.json',
    // better-sqlite3 : seul le binaire de la plateforme ciblée est utile à l'exécution
    // (sources C, en-têtes node-addon-api et binaires des autres plateformes exclus).
    '!**/node_modules/better-sqlite3/{deps,src,binding.gyp,README.md}',
    '!**/node_modules/better-sqlite3/prebuilds/*.node',
    '**/node_modules/better-sqlite3/prebuilds/${platform}-${arch}.node',
    '!**/node_modules/node-addon-api/**',
  ],
  // Langues de Chromium embarquées : uniquement celles de l'interface (≈ 40 Mo économisés).
  electronLanguages: ['fr', 'en-US'],
  extraResources: [
    { from: '../../frontend/desktop-ui/dist', to: 'ui' },
    { from: '../../frontend/share-page/dist', to: 'share' },
    // Extension navigateur construite (Chrome / Edge, Firefox), ouverte depuis Réglages (§12).
    { from: '../../frontend/browser-extension/dist', to: 'browser-extension' },
    // aria2c embarqué (§5.1), récupéré et vérifié par scripts/fetch-binaries.mjs.
    { from: 'resources/bin/${platform}-${arch}', to: 'bin', filter: ['aria2c', 'aria2c.exe'] },
  ],
  asar: true,
  npmRebuild: false,
  compression: 'normal',
  win: {
    icon: 'resources/icons/icon.png',
    target: [{ target: 'nsis', arch: ['x64'] }],
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    deleteAppDataOnUninstall: false,
    shortcutName: brand.productName,
  },
  linux: {
    icon: 'resources/icons/icon.png',
    category: 'Utility',
    target: [
      { target: 'AppImage', arch: ['x64'] },
      { target: 'deb', arch: ['x64'] },
    ],
  },
};

export default config;
