import type { BinaryManifest, BinaryName, BinaryState } from '@app/shared';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Aria2DownloadOptions } from '../src/core/binaries/aria2-cli';
import { BinaryManager, type BinaryManagerOptions } from '../src/core/binaries/manager';
import { executableFileName } from '../src/core/binaries/platform';
import { createZip } from './helpers/zip';

const exe = (name: string) => executableFileName(name);
const zip = createZip({
  [`ffmpeg-8/bin/${exe('ffmpeg')}`]: 'ff',
  [`ffmpeg-8/bin/${exe('ffprobe')}`]: 'fp',
});
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

function manifest(
  overrides: { ffmpegVersion?: string; ffmpegSha?: string; revision?: number } = {},
): BinaryManifest {
  const artifact = (archive: 'zip' | 'none', size: number, sha256: string) => ({
    urls: ['https://exemple.invalid/f'],
    sha256,
    size,
    archive,
  });
  return {
    schemaVersion: 1,
    revision: overrides.revision ?? 1,
    published: '2026-10-24',
    binaries: {
      aria2: {
        version: '1.37.0',
        bundled: true,
        executables: ['aria2c'],
        platforms: { 'win32-x64': artifact('zip', 1, '0'.repeat(64)) },
      },
      ffmpeg: {
        version: overrides.ffmpegVersion ?? '8.1',
        bundled: false,
        executables: ['ffmpeg', 'ffprobe'],
        platforms: { 'win32-x64': artifact('zip', zip.length, overrides.ffmpegSha ?? sha(zip)) },
      },
      'yt-dlp': {
        version: '2026.10.21',
        bundled: false,
        executables: ['yt-dlp'],
        platforms: { 'win32-x64': artifact('none', 3, sha(Buffer.from('ytd'))) },
      },
      // Aucun build pour la cible : état `unsupported`.
      whisper: { version: 'b1', bundled: false, executables: ['whisper-cli'], platforms: {} },
    },
  };
}

let root: string;
let binDir: string;
let bundledDir: string;
let events: Array<[BinaryName, BinaryState]>;

/** Téléchargeur simulé : écrit le contenu voulu, signale une progression, respecte l'annulation. */
function fakeDownload(content: Record<string, Buffer>, behaviour: 'ok' | 'wait-abort' = 'ok') {
  const calls: Aria2DownloadOptions[] = [];
  const download = async (options: Aria2DownloadOptions) => {
    calls.push(options);
    const data = content[options.fileName.split('-')[0] ?? ''] ?? Buffer.alloc(0);
    if (behaviour === 'wait-abort') {
      writeFileSync(join(options.dir, options.fileName), data.subarray(0, 1));
      options.onProgress?.({ bytesDone: 1, bytesTotal: data.length, speed: 10 });
      await new Promise<void>((resolve) =>
        options.signal?.addEventListener('abort', () => resolve()),
      );
      return { aborted: true };
    }
    options.onProgress?.({ bytesDone: data.length, bytesTotal: data.length, speed: 100, eta: 0 });
    writeFileSync(join(options.dir, options.fileName), data);
    return { aborted: false };
  };
  return { download, calls };
}

function makeManager(extra: Partial<BinaryManagerOptions> = {}) {
  return new BinaryManager({
    binDir,
    manifest: manifest(),
    target: 'win32-x64',
    bundledDir,
    onState: (name, state) => events.push([name, state]),
    freeSpace: async () => 10 * 1024 ** 3,
    progressIntervalMs: 0,
    ...extra,
  });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'binaries-test-'));
  binDir = join(root, 'bin');
  bundledDir = join(root, 'bundled');
  mkdirSync(bundledDir, { recursive: true });
  writeFileSync(join(bundledDir, exe('aria2c')), '');
  events = [];
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('BinaryManager — états initiaux', () => {
  it('embarqué prêt, à installer avec sa taille, plateforme non prise en charge', async () => {
    const manager = makeManager();
    await manager.init();
    expect(manager.status()).toEqual({
      aria2: { status: 'ready', version: '1.37.0' },
      ffmpeg: { status: 'absent', size: zip.length },
      'yt-dlp': { status: 'absent', size: 3 },
      whisper: { status: 'unsupported' },
    });
  });

  it('aria2 absent de l’installation : erreur explicite', async () => {
    rmSync(join(bundledDir, exe('aria2c')));
    const manager = makeManager();
    await manager.init();
    expect(manager.state('aria2')).toMatchObject({ status: 'error', code: 'missing' });
  });

  it('cible inconnue : tout est indisponible', async () => {
    const manager = makeManager({ target: null });
    await manager.init();
    expect(Object.values(manager.status()).every((s) => s.status === 'unsupported')).toBe(true);
  });
});

describe('BinaryManager — installation', () => {
  it('télécharge, vérifie, extrait et rend les exécutables disponibles', async () => {
    const { download, calls } = fakeDownload({ ffmpeg: zip });
    const manager = makeManager({ download });
    await manager.init();
    await manager.install('ffmpeg');

    expect(events.map(([, s]) => s.status)).toEqual([
      'downloading',
      'downloading',
      'installing',
      'ready',
    ]);
    expect(manager.state('ffmpeg')).toEqual({ status: 'ready', version: '8.1' });
    expect(calls[0]!.aria2Path).toBe(join(bundledDir, exe('aria2c')));
    const ffprobe = manager.executablePath('ffmpeg', 'ffprobe');
    expect(readFileSync(ffprobe, 'utf8')).toBe('fp');
    expect(ffprobe.startsWith(join(binDir, 'ffmpeg', '8.1'))).toBe(true);
    // Archive supprimée après installation.
    expect(existsSync(join(binDir, '.downloads', calls[0]!.fileName))).toBe(false);
  });

  it('l’installation survit à un redémarrage', async () => {
    const { download } = fakeDownload({ ffmpeg: zip });
    const first = makeManager({ download });
    await first.init();
    await first.install('ffmpeg');
    const second = makeManager();
    await second.init();
    expect(second.state('ffmpeg')).toEqual({ status: 'ready', version: '8.1' });
  });

  it('SHA-256 invalide : fichier refusé et supprimé, rien d’installé', async () => {
    const { download, calls } = fakeDownload({ ffmpeg: zip });
    const manager = makeManager({ download, manifest: manifest({ ffmpegSha: 'f'.repeat(64) }) });
    await manager.init();
    await manager.install('ffmpeg');
    expect(manager.state('ffmpeg')).toMatchObject({ status: 'error', code: 'checksum' });
    expect(existsSync(join(binDir, '.downloads', calls[0]!.fileName))).toBe(false);
    expect(existsSync(join(binDir, 'ffmpeg', '8.1'))).toBe(false);
    expect(() => manager.executablePath('ffmpeg')).toThrow(/n'est pas installé/);
  });

  it('annulation : retour à « absent », le fichier partiel est gardé pour la reprise', async () => {
    const { download, calls } = fakeDownload({ ffmpeg: zip }, 'wait-abort');
    const manager = makeManager({ download });
    await manager.init();
    const running = manager.install('ffmpeg');
    await new Promise((resolve) => setTimeout(resolve, 20));
    manager.cancel('ffmpeg');
    await running;
    expect(manager.state('ffmpeg')).toEqual({ status: 'absent', size: zip.length });
    expect(existsSync(join(binDir, '.downloads', calls[0]!.fileName))).toBe(true);
  });

  it('espace disque insuffisant : refus avant tout téléchargement', async () => {
    const { download, calls } = fakeDownload({ ffmpeg: zip });
    const manager = makeManager({ download, freeSpace: async () => 10 });
    await manager.init();
    await manager.install('ffmpeg');
    expect(manager.state('ffmpeg')).toMatchObject({ status: 'error', code: 'disk-full' });
    expect(calls).toHaveLength(0);
  });

  it('binaire sans archive (yt-dlp) : le fichier devient l’exécutable', async () => {
    const { download } = fakeDownload({ yt: Buffer.from('ytd') });
    const manager = makeManager({ download });
    await manager.init();
    await manager.install('yt-dlp');
    expect(readFileSync(manager.executablePath('yt-dlp'), 'utf8')).toBe('ytd');
  });

  it('refuse d’installer un binaire embarqué ou indisponible', async () => {
    const manager = makeManager();
    await manager.init();
    expect(() => manager.install('aria2')).toThrow(/inclus/);
    expect(() => manager.install('whisper')).toThrow(/pas disponible/);
  });

  it('un seul téléchargement à la fois par binaire', async () => {
    const { download, calls } = fakeDownload({ ffmpeg: zip }, 'wait-abort');
    const manager = makeManager({ download });
    await manager.init();
    const first = manager.install('ffmpeg');
    await manager.install('ffmpeg');
    manager.cancel('ffmpeg');
    await first;
    expect(calls).toHaveLength(1);
  });
});

describe('BinaryManager — mises à jour et nettoyage', () => {
  it('nouvelle version au manifeste : « mise à jour disponible », puis remplacement', async () => {
    const { download } = fakeDownload({ ffmpeg: zip });
    const v1 = makeManager({ download });
    await v1.init();
    await v1.install('ffmpeg');

    const v2 = makeManager({ download, manifest: manifest({ ffmpegVersion: '8.2' }) });
    await v2.init();
    expect(v2.state('ffmpeg')).toEqual({
      status: 'update-available',
      version: '8.1',
      latestVersion: '8.2',
      size: zip.length,
    });
    await v2.install('ffmpeg');
    expect(v2.state('ffmpeg')).toEqual({ status: 'ready', version: '8.2' });
    expect(existsSync(join(binDir, 'ffmpeg', '8.1'))).toBe(false);
  });

  it('setManifest recalcule les états et notifie', async () => {
    const { download } = fakeDownload({ ffmpeg: zip });
    const manager = makeManager({ download });
    await manager.init();
    await manager.install('ffmpeg');
    events = [];
    expect(manager.setManifest(manifest({ ffmpegVersion: '9.0', revision: 2 }))).toBe(true);
    expect(events).toEqual([
      [
        'ffmpeg',
        { status: 'update-available', version: '8.1', latestVersion: '9.0', size: zip.length },
      ],
    ]);
  });

  it('au démarrage : extraction interrompue et téléchargements obsolètes supprimés', async () => {
    mkdirSync(join(binDir, 'ffmpeg', '8.1.staging'), { recursive: true });
    mkdirSync(join(binDir, '.downloads'), { recursive: true });
    writeFileSync(join(binDir, '.downloads', 'ffmpeg-7.0-win32-x64.zip'), 'old');
    writeFileSync(join(binDir, '.downloads', 'ffmpeg-8.1-win32-x64.zip'), 'partiel');
    const manager = makeManager();
    await manager.init();
    expect(existsSync(join(binDir, 'ffmpeg', '8.1.staging'))).toBe(false);
    expect(existsSync(join(binDir, '.downloads', 'ffmpeg-7.0-win32-x64.zip'))).toBe(false);
    expect(existsSync(join(binDir, '.downloads', 'ffmpeg-8.1-win32-x64.zip'))).toBe(true);
  });
});
