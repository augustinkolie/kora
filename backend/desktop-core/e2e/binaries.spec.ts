// Critère de fin de la Phase 1 : installer FFmpeg depuis l'interface, couper le réseau au milieu,
// le rétablir, l'installation reprend et se termine ; un fichier corrompu est rejeté.
// Serveur HTTP local + manifeste de test (APP_BINARIES_MANIFEST, ignoré par l'app empaquetée).
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoLoggedErrors } from './helpers/log';
import { startTestServer, type TestServer } from '../test/helpers/server';
import { createZip } from '../test/helpers/zip';

const appDir = join(__dirname, '..');
const target = `${process.platform}-${process.arch}`;
const exe = (name: string) => (process.platform === 'win32' ? `${name}.exe` : name);
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

// 6 Mo incompressibles : ~4 s à 1,6 Mo/s, le temps de couper le réseau en cours de route.
const ffmpegZip = createZip({
  [`ffmpeg-test/bin/${exe('ffmpeg')}`]: randomBytes(6 * 1024 * 1024),
  [`ffmpeg-test/bin/${exe('ffprobe')}`]: 'ffprobe',
});
const ytDlp = Buffer.from('yt-dlp de test');

let server: TestServer;
let userData: string;
let manifestFile: string;
let app: ElectronApplication;
let page: Page;

function launchEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  }
  return {
    ...env,
    APP_USER_DATA_DIR: userData,
    APP_UI_URL: '',
    APP_BINARIES_MANIFEST: manifestFile,
  };
}

async function launch() {
  app = await electron.launch({ args: [appDir], env: launchEnv() });
  page = await app.firstWindow();
  await page.getByRole('navigation').waitFor();
}

test.beforeAll(async () => {
  server = await startTestServer({
    files: { '/ffmpeg.zip': ffmpegZip, '/yt-dlp': ytDlp },
    chunkSize: 16 * 1024,
    chunkDelayMs: 40,
  });
  userData = mkdtempSync(join(tmpdir(), 'e2e-binaries-'));
  manifestFile = join(userData, 'test-manifest.json');
  const artifact = (path: string, sha256: string, size: number, archive: string) => ({
    urls: [server.url(path)],
    sha256,
    size,
    archive,
  });
  writeFileSync(
    manifestFile,
    JSON.stringify({
      schemaVersion: 1,
      revision: 1,
      published: 'e2e',
      binaries: {
        // aria2 réel, embarqué : son artefact n'est jamais téléchargé ici.
        aria2: {
          version: '1.37.0',
          bundled: true,
          executables: ['aria2c'],
          platforms: { [target]: artifact('/none', '0'.repeat(64), 1, 'zip') },
        },
        ffmpeg: {
          version: '8.1-test',
          bundled: false,
          executables: ['ffmpeg', 'ffprobe'],
          platforms: { [target]: artifact('/ffmpeg.zip', sha(ffmpegZip), ffmpegZip.length, 'zip') },
        },
        // Empreinte volontairement fausse : le fichier doit être rejeté.
        'yt-dlp': {
          version: 'test',
          bundled: false,
          executables: ['yt-dlp'],
          platforms: { [target]: artifact('/yt-dlp', 'f'.repeat(64), ytDlp.length, 'none') },
        },
        whisper: { version: 'test', bundled: false, executables: ['whisper-cli'], platforms: {} },
      },
    }),
  );
  await launch();
});

test.afterAll(async () => {
  await app?.close();
  await server?.close();
  expectNoLoggedErrors(userData);
  rmSync(userData, { recursive: true, force: true });
});

test('les pages de module affichent l’état de leurs outils', async () => {
  await page.locator('[data-module="downloads"]').click();
  await expect(page.locator('[data-binary="aria2"]')).toHaveAttribute('data-status', 'ready');
  await page.locator('[data-module="transcription"]').click();
  await expect(page.locator('[data-binary="whisper"]')).toHaveAttribute(
    'data-status',
    'unsupported',
  );
  await page.locator('[data-module="converter"]').click();
  const ffmpeg = page.locator('[data-binary="ffmpeg"]');
  await expect(ffmpeg).toHaveAttribute('data-status', 'absent');
  await expect(ffmpeg.getByRole('button', { name: /Installer — 6\sMo/ })).toBeVisible();
});

test('FFmpeg : coupure réseau en plein téléchargement, puis reprise jusqu’au bout', async () => {
  test.setTimeout(90_000);
  const ffmpeg = page.locator('[data-binary="ffmpeg"]');
  await ffmpeg.getByRole('button', { name: /Installer/ }).click();

  // Confirmation explicite, taille affichée avant le téléchargement.
  const dialog = page.getByRole('dialog', { name: 'Installer FFmpeg ?' });
  await expect(dialog).toContainText(/6\sMo à télécharger/);
  await dialog.getByRole('button', { name: 'Installer', exact: true }).click();

  await expect(ffmpeg).toHaveAttribute('data-status', 'downloading');
  await expect.poll(() => server.bytesSent(), { timeout: 20_000 }).toBeGreaterThan(1024 * 1024);

  // Coupure réseau de 4 s.
  server.goOffline();
  const startsBeforeCut = server.requestedStarts.length;
  await page.waitForTimeout(4000);
  await expect(ffmpeg).toHaveAttribute('data-status', 'downloading');
  server.goOnline();

  await expect(ffmpeg).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
  // Après la coupure, aria2 a repris des segments entamés plutôt que de tout recommencer.
  expect(server.requestedStarts.slice(startsBeforeCut).some((start) => start > 0)).toBe(true);
  expect(server.bytesSent()).toBeLessThan(ffmpegZip.length * 1.5);
});

test('yt-dlp : un fichier corrompu est rejeté', async () => {
  await page.locator('[data-module="media"]').click();
  await page
    .getByRole('dialog', { name: 'Avant de télécharger' })
    .getByRole('button', { name: 'J’ai compris' })
    .click();
  const ytdlp = page.locator('[data-binary="yt-dlp"]');
  await ytdlp.getByRole('button', { name: /Installer/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Installer', exact: true }).click();
  await expect(ytdlp).toHaveAttribute('data-status', 'error', { timeout: 30_000 });
  await expect(ytdlp.getByRole('alert')).toContainText('corrompu');
  await expect(ytdlp.getByRole('button', { name: 'Réessayer' })).toBeVisible();
  // FFmpeg, installé au test précédent, est bien prêt sur la même page.
  await expect(page.locator('[data-binary="ffmpeg"]')).toHaveAttribute('data-status', 'ready');
});

test('l’installation de FFmpeg persiste après redémarrage', async () => {
  await app.close();
  await launch();
  await page.locator('[data-module="trimmer"]').click();
  await expect(page.locator('[data-binary="ffmpeg"]')).toHaveAttribute('data-status', 'ready');
});
