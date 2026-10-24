// Développement du desktop (§3.2) :
// 1. serveur Vite de frontend/desktop-ui sur http://localhost:5173 (rechargement à chaud) ;
// 2. tsup en mode surveillance pour backend/desktop-core ;
// 3. Electron, redémarré à chaque reconstruction du backend.
// Aucun shell : chaque outil est lancé directement avec Node.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const uiDir = join(root, 'frontend', 'desktop-ui');
const coreDir = join(root, 'backend', 'desktop-core');
const require = createRequire(join(coreDir, 'package.json'));
const electronBinary = require('electron');
const tsupCli = join(dirname(require.resolve('tsup/package.json')), 'dist', 'cli-default.js');

const log = (message) => console.log(`[dev] ${message}`);

/** Arrête un processus et ses enfants (Electron lance plusieurs processus sous Windows). */
function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

const vite = await createServer({ root: uiDir, configFile: join(uiDir, 'vite.config.ts') });
await vite.listen();
const uiUrl = vite.resolvedUrls?.local[0] ?? 'http://localhost:5173/';
log(`Interface servie sur ${uiUrl}`);

let electron;
let restarting = false;
let stopping = false;

/** ELECTRON_RUN_AS_NODE (posé par VS Code) ferait tourner Electron comme un simple Node. */
function electronEnv() {
  const env = { ...process.env, APP_UI_URL: uiUrl, NODE_ENV: 'development' };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

function startElectron() {
  electron = spawn(electronBinary, ['.'], {
    cwd: coreDir,
    stdio: 'inherit',
    env: electronEnv(),
  });
  electron.on('exit', (code) => {
    if (restarting || stopping) return;
    log(`Electron fermé (code ${code ?? 0}), arrêt du mode développement.`);
    void shutdown(0);
  });
}

// Premier démarrage puis redémarrage d'Electron à chaque build réussi de main/preload.
let debounce;
function onBuildSuccess() {
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    if (!electron) {
      log('Démarrage d’Electron');
      startElectron();
      return;
    }
    log('Backend modifié : redémarrage d’Electron');
    restarting = true;
    electron.once('exit', () => {
      restarting = false;
      startElectron();
    });
    killTree(electron);
  }, 300);
}

const tsup = spawn(process.execPath, [tsupCli, '--watch'], {
  cwd: coreDir,
  stdio: ['ignore', 'pipe', 'inherit'],
});
tsup.stdout.on('data', (chunk) => {
  const text = chunk.toString();
  process.stdout.write(text);
  if (/Build success/.test(text)) onBuildSuccess();
});
tsup.on('exit', (code) => {
  if (!stopping) void shutdown(code ?? 1);
});

async function shutdown(code) {
  if (stopping) return;
  stopping = true;
  killTree(electron);
  killTree(tsup);
  await vite.close();
  process.exit(code);
}

process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));
