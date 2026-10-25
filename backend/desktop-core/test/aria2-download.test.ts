// Tests d'intégration avec le vrai aria2c embarqué (récupéré par scripts/fetch-binaries.mjs,
// lancé automatiquement par le script `test` de ce paquet) et un serveur HTTP local.
import type { BinaryManifest } from '@app/shared';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  downloadWithAria2,
  DownloadError,
  type Aria2Progress,
} from '../src/core/binaries/aria2-cli';
import { BinaryManager } from '../src/core/binaries/manager';
import { currentTarget, executableFileName } from '../src/core/binaries/platform';
import { startTestServer, type TestServer } from './helpers/server';
import { createZip } from './helpers/zip';

const bundledDir = join(__dirname, '..', 'resources', 'bin', `${process.platform}-${process.arch}`);
const aria2Path = join(bundledDir, executableFileName('aria2c'));
const payload = randomBytes(6 * 1024 * 1024);
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

let dir: string;
let server: TestServer;

beforeEach(async () => {
  if (!existsSync(aria2Path)) {
    throw new Error(`aria2c absent (${aria2Path}) : lancez « pnpm fetch:binaries ».`);
  }
  dir = mkdtempSync(join(tmpdir(), 'aria2-test-'));
  // 400 Kio/s par connexion (1,6 Mo/s avec les 4 connexions d'aria2) : ~4 s pour 6 Mo.
  server = await startTestServer({
    files: { '/payload.bin': payload },
    chunkSize: 16 * 1024,
    chunkDelayMs: 40,
  });
});

afterEach(async () => {
  await server.close();
  rmSync(dir, { recursive: true, force: true });
});

function waitFor(condition: () => boolean, timeoutMs = 20_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (condition()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('délai dépassé'));
      }
    }, 20);
  });
}

describe('aria2 en ligne de commande (intégration)', () => {
  it('reprend un téléchargement interrompu sans recommencer', { timeout: 60_000 }, async () => {
    const controller = new AbortController();
    const first = downloadWithAria2({
      aria2Path,
      urls: [server.url('/payload.bin')],
      dir,
      fileName: 'payload.bin',
      signal: controller.signal,
    });
    // Interruption brutale (processus tué) après ~1 Mo, puis 1,2 s pour l'état enregistré.
    await waitFor(() => server.bytesSent() > 1024 * 1024);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    controller.abort();
    expect(await first).toEqual({ aborted: true });
    expect(existsSync(join(dir, 'payload.bin.aria2'))).toBe(true);

    const startsBefore = server.requestedStarts.length;
    const sentBefore = server.bytesSent();
    const progress: Aria2Progress[] = [];
    expect(
      await downloadWithAria2({
        aria2Path,
        urls: [server.url('/payload.bin')],
        dir,
        fileName: 'payload.bin',
        onProgress: (p) => progress.push(p),
      }),
    ).toEqual({ aborted: false });

    // aria2 sonde d'abord l'octet 0, puis reprend chaque segment là où il s'était arrêté :
    // la reprise transfère nettement moins que le fichier entier.
    const resumed = server.requestedStarts.slice(startsBefore);
    expect(resumed.filter((start) => start > 0).length).toBeGreaterThan(0);
    expect(server.bytesSent() - sentBefore).toBeLessThan(payload.length * 0.8);
    expect(sha(readFileSync(join(dir, 'payload.bin')))).toBe(sha(payload));
    expect(existsSync(join(dir, 'payload.bin.aria2'))).toBe(false);
  });

  it('survit à une coupure réseau en cours de téléchargement', { timeout: 60_000 }, async () => {
    const download = downloadWithAria2({
      aria2Path,
      urls: [server.url('/payload.bin')],
      dir,
      fileName: 'payload.bin',
      retryWait: 1,
    });
    await waitFor(() => server.bytesSent() > 1024 * 1024);
    server.goOffline();
    const sentAtCut = server.bytesSent();
    await new Promise((resolve) => setTimeout(resolve, 3000));
    server.goOnline();
    expect(await download).toEqual({ aborted: false });
    expect(sha(readFileSync(join(dir, 'payload.bin')))).toBe(sha(payload));
    // Moins que la taille totale renvoyée après la coupure : le déjà-téléchargé n'a pas été redemandé.
    expect(server.bytesSent() - sentAtCut).toBeLessThan(payload.length);
  });

  it(
    'un miroir introuvable ne bloque pas : la source suivante est utilisée',
    { timeout: 60_000 },
    async () => {
      expect(
        await downloadWithAria2({
          aria2Path,
          urls: [server.url('/miroir-absent.bin'), server.url('/payload.bin')],
          dir,
          fileName: 'payload.bin',
        }),
      ).toEqual({ aborted: false });
      expect(sha(readFileSync(join(dir, 'payload.bin')))).toBe(sha(payload));
    },
  );

  it('fichier introuvable : erreur réseau explicite', { timeout: 30_000 }, async () => {
    await expect(
      downloadWithAria2({ aria2Path, urls: [server.url('/absent.bin')], dir, fileName: 'x.bin' }),
    ).rejects.toSatisfy(
      (error: unknown) => error instanceof DownloadError && error.code === 'network',
    );
  });
});

describe('BinaryManager avec aria2 réel (intégration)', () => {
  const archive = createZip({
    [`ffmpeg/bin/${executableFileName('ffmpeg')}`]: 'ff',
    [`ffmpeg/bin/${executableFileName('ffprobe')}`]: 'fp',
  });

  function manifestFor(url: string, sha256: string): BinaryManifest {
    const target = currentTarget()!;
    const none = { urls: [url], sha256, size: archive.length, archive: 'zip' as const };
    return {
      schemaVersion: 1,
      revision: 1,
      published: 'test',
      binaries: {
        aria2: {
          version: '1.37.0',
          bundled: true,
          executables: ['aria2c'],
          platforms: { [target]: none },
        },
        ffmpeg: {
          version: '8.1',
          bundled: false,
          executables: ['ffmpeg', 'ffprobe'],
          platforms: { [target]: none },
        },
        'yt-dlp': { version: '1', bundled: false, executables: ['yt-dlp'], platforms: {} },
        whisper: { version: '1', bundled: false, executables: ['whisper-cli'], platforms: {} },
      },
    };
  }

  it(
    'installe depuis le serveur, puis refuse une archive corrompue',
    { timeout: 60_000 },
    async () => {
      const archiveServer = await startTestServer({ files: { '/ffmpeg.zip': archive } });
      try {
        const ok = new BinaryManager({
          binDir: join(dir, 'bin'),
          manifest: manifestFor(archiveServer.url('/ffmpeg.zip'), sha(archive)),
          target: currentTarget(),
          bundledDir,
          onState: () => {},
        });
        await ok.init();
        await ok.install('ffmpeg');
        expect(ok.state('ffmpeg')).toEqual({ status: 'ready', version: '8.1' });
        expect(readFileSync(ok.executablePath('ffmpeg'), 'utf8')).toBe('ff');

        const corrupted = new BinaryManager({
          binDir: join(dir, 'bin2'),
          manifest: manifestFor(archiveServer.url('/ffmpeg.zip'), 'a'.repeat(64)),
          target: currentTarget(),
          bundledDir,
          onState: () => {},
        });
        await corrupted.init();
        await corrupted.install('ffmpeg');
        expect(corrupted.state('ffmpeg')).toMatchObject({ status: 'error', code: 'checksum' });
      } finally {
        await archiveServer.close();
      }
    },
  );
});
