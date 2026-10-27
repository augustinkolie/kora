// Intégration du module Téléchargements : vrai démon aria2, vraie file des tâches, serveur local.
import type { Job } from '@app/shared';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Aria2Daemon } from '../src/core/aria2/daemon';
import { executableFileName } from '../src/core/binaries/platform';
import { openDatabase, type Db } from '../src/core/db';
import { DownloadsService, type SystemApi } from '../src/core/downloads/service';
import { bencode } from '../src/core/downloads/torrent';
import { JobFiles, type FileSystemApi } from '../src/core/jobs/files';
import { JobQueue } from '../src/core/jobs/queue';
import { JobRepository } from '../src/core/jobs/repository';
import { SettingsService } from '../src/core/settings';
import { startTestServer, type TestServer } from './helpers/server';

const aria2Path = join(
  __dirname,
  '..',
  'resources',
  'bin',
  `${process.platform}-${process.arch}`,
  executableFileName('aria2c'),
);
const payload = randomBytes(6 * 1024 * 1024);
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

let dir: string;
let downloadDir: string;
let db: Db;
let server: TestServer;
let daemon: Aria2Daemon;
let queue: JobQueue;
let settings: SettingsService;
let service: DownloadsService;
let files: JobFiles;
let system: SystemApi &
  FileSystemApi & { trashed: string[]; clipboard: string[]; notified: string[] };

const waitFor = async (condition: () => boolean, timeoutMs = 30_000) => {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('délai dépassé');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
};
const statusOf = (id: string) => queue.get(id).status;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'downloads-test-'));
  downloadDir = join(dir, 'Téléchargements');
  db = openDatabase(join(dir, 'data.db'));
  settings = new SettingsService(db);
  // ~800 Kio/s par connexion : le temps d'interrompre en cours de route.
  server = await startTestServer({
    files: { '/video.mp4': payload, '/doc.pdf': Buffer.from('pdf') },
    chunkSize: 16 * 1024,
    chunkDelayMs: 20,
  });
  daemon = new Aria2Daemon({ aria2Path, restartDelaysMs: [100, 200, 400] });
  queue = new JobQueue({
    repository: new JobRepository(db),
    onStatus: () => {},
    onProgress: () => {},
    onRemoved: () => {},
  });
  system = {
    trashed: [],
    clipboard: [],
    notified: [],
    downloadsPath: () => downloadDir,
    pickDirectory: async () => null,
    pickTorrentFile: async () => null,
    openPath: async () => '',
    showItemInFolder: () => {},
    trashItem: async (path) => {
      system.trashed.push(path);
      rmSync(path, { force: true, recursive: true });
    },
    writeClipboard: (text) => system.clipboard.push(text),
    notifyCompleted: (job: Job) => system.notified.push(job.title),
  };
  service = new DownloadsService({
    daemon,
    queue,
    settings,
    system,
    torrentsDir: join(dir, 'torrents'),
  });
  files = new JobFiles(queue, system);
  queue.register('downloads', service.executor);
  daemon.start();
  await daemon.ready();
});

afterEach(async () => {
  queue.shutdown();
  daemon.stop();
  await server.close();
  await new Promise((resolve) => setTimeout(resolve, 300));
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('Téléchargements (intégration aria2)', () => {
  it(
    'télécharge un lien : fichier vérifié, nom enregistré, notification, dossier mémorisé',
    { timeout: 60_000 },
    async () => {
      const { jobIds } = await service.add({
        urls: [server.url('/video.mp4')],
        dir: downloadDir,
        segments: 4,
      });
      const [id] = jobIds as [string];
      await waitFor(() => statusOf(id) === 'completed');
      const job = queue.get(id);
      expect(job.output?.path).toBe(join(downloadDir, 'video.mp4'));
      expect(job.title).toBe('video.mp4');
      expect(sha(readFileSync(join(downloadDir, 'video.mp4')))).toBe(sha(payload));
      expect(system.notified).toEqual(['video.mp4']);
      expect(settings.get().recentDirs).toEqual([downloadDir]);
      expect(settings.get().categoryDirs.video).toBe(downloadDir);
    },
  );

  it(
    'pause en cours de route puis reprise : le fichier n’est pas recommencé',
    { timeout: 60_000 },
    async () => {
      const [id] = (
        await service.add({ urls: [server.url('/video.mp4')], dir: downloadDir, segments: 4 })
      ).jobIds as [string];
      await waitFor(() => (queue.get(id).progress?.bytesDone ?? 0) > 2 * 1024 * 1024);
      await new Promise((resolve) => setTimeout(resolve, 1200));
      queue.pause(id);
      await waitFor(() => statusOf(id) === 'paused');
      expect(existsSync(join(downloadDir, 'video.mp4.aria2'))).toBe(true);

      const sentBefore = server.bytesSent();
      queue.resume(id);
      await waitFor(() => statusOf(id) === 'completed');
      expect(sha(readFileSync(join(downloadDir, 'video.mp4')))).toBe(sha(payload));
      expect(server.bytesSent() - sentBefore).toBeLessThan(payload.length * 0.8);
    },
  );

  it(
    'aria2 plante en plein téléchargement : redémarrage et reprise jusqu’au bout',
    { timeout: 60_000 },
    async () => {
      const [id] = (
        await service.add({ urls: [server.url('/video.mp4')], dir: downloadDir, segments: 4 })
      ).jobIds as [string];
      await waitFor(() => (queue.get(id).progress?.bytesDone ?? 0) > 2 * 1024 * 1024);
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const pid = (daemon as unknown as { child: { pid: number } }).child.pid;
      process.kill(pid, 'SIGKILL');
      await waitFor(() => statusOf(id) === 'completed');
      expect(daemon.generation).toBe(2);
      expect(sha(readFileSync(join(downloadDir, 'video.mp4')))).toBe(sha(payload));
    },
  );

  it('lien introuvable : échec avec un message clair', { timeout: 30_000 }, async () => {
    const [id] = (
      await service.add({ urls: [server.url('/absent.zip')], dir: downloadDir, segments: 1 })
    ).jobIds as [string];
    await waitFor(() => statusOf(id) === 'failed');
    expect(queue.get(id).error).toEqual({
      code: 'NOT_FOUND',
      message: 'Le fichier est introuvable sur le serveur. Vérifiez le lien.',
    });
  });

  it(
    'serveur qui exige le Referer (lien reçu de l’extension) : envoyé par aria2, gardé avec la tâche',
    { timeout: 60_000 },
    async () => {
      const referer = 'https://cours.exemple.org/lecon-3';
      const guarded = await startTestServer({
        files: { '/protege.pdf': Buffer.from('protégé') },
        authorize: (_path, headers) => headers.referer === referer,
      });
      try {
        const without = (
          await service.add({ urls: [guarded.url('/protege.pdf')], dir: downloadDir, segments: 1 })
        ).jobIds[0] as string;
        await waitFor(() => statusOf(without) === 'failed');
        const [id] = (
          await service.add({
            urls: [guarded.url('/protege.pdf')],
            dir: join(downloadDir, 'avec'),
            segments: 1,
            referer,
          })
        ).jobIds as [string];
        expect(queue.get(id).input).toMatchObject({ referer });
        await waitFor(() => statusOf(id) === 'completed');
        expect(readFileSync(join(downloadDir, 'avec', 'protege.pdf'), 'utf8')).toBe('protégé');
      } finally {
        await guarded.close();
      }
    },
  );

  it('plusieurs liens et renommage', { timeout: 60_000 }, async () => {
    const { jobIds } = await service.add({
      urls: [server.url('/doc.pdf')],
      dir: downloadDir,
      fileName: 'mon cours.pdf',
      segments: 1,
    });
    await waitFor(() => statusOf(jobIds[0]!) === 'completed');
    expect(readFileSync(join(downloadDir, 'mon cours.pdf'), 'utf8')).toBe('pdf');
    expect(settings.get().categoryDirs.document).toBe(downloadDir);
  });

  it(
    'suppression d’un téléchargement en cours avec son fichier : annulé puis mis à la corbeille',
    { timeout: 60_000 },
    async () => {
      const [id] = (
        await service.add({ urls: [server.url('/video.mp4')], dir: downloadDir, segments: 4 })
      ).jobIds as [string];
      await waitFor(() => (queue.get(id).progress?.bytesDone ?? 0) > 1024 * 1024);
      await files.delete({ jobId: id, deleteFile: true });
      expect(() => queue.get(id)).toThrow();
      expect(system.trashed).toContain(join(downloadDir, 'video.mp4'));
      expect(existsSync(join(downloadDir, 'video.mp4'))).toBe(false);
    },
  );

  it('copier le lien', async () => {
    const [id] = (
      await service.add({ urls: [server.url('/doc.pdf')], dir: downloadDir, segments: 1 })
    ).jobIds as [string];
    files.copyLink(id);
    expect(system.clipboard).toEqual([server.url('/doc.pdf')]);
  });

  it('limite de vitesse globale appliquée à aria2', async () => {
    await service.applySpeedLimit(256 * 1024);
    const rpc = await daemon.ready();
    const options = await rpc.call<Record<string, string>>('aria2.getGlobalOption');
    expect(options['max-overall-download-limit']).toBe('262144');
  });

  it(
    'torrent : fichiers listés, seuls les fichiers choisis sont sélectionnés',
    { timeout: 30_000 },
    async () => {
      const torrentPath = join(dir, 'cours.torrent');
      const info = {
        name: Buffer.from('Cours'),
        'piece length': 16384,
        pieces: Buffer.alloc(20),
        files: [
          { length: 1000, path: [Buffer.from('a.mp4')] },
          { length: 2000, path: [Buffer.from('b.pdf')] },
          { length: 3000, path: [Buffer.from('c.mp3')] },
        ],
      };
      writeFileSync(
        torrentPath,
        bencode({ announce: Buffer.from('http://127.0.0.1:9/announce'), info }),
      );
      system.pickTorrentFile = async () => torrentPath;
      const inspection = await service.pickTorrent();
      expect(inspection?.files.map((file) => [file.index, file.path, file.size])).toEqual([
        [1, 'Cours/a.mp4', 1000],
        [2, 'Cours/b.pdf', 2000],
        [3, 'Cours/c.mp3', 3000],
      ]);
      const { jobId } = await service.addTorrent({
        inspectionId: inspection!.inspectionId,
        dir: downloadDir,
        selectFiles: [1, 3],
      });
      await waitFor(() => statusOf(jobId) === 'running');
      // Sans pair disponible, le torrent attend : on vérifie la sélection transmise à aria2.
      const rpc = await daemon.ready();
      await waitFor(() => queue.get(jobId).output?.path !== undefined, 10_000);
      const active = await rpc.call<Array<{ gid: string }>>('aria2.tellActive', ['gid']);
      const files = await rpc.call<Array<{ index: string; selected: string }>>(
        'aria2.getFiles',
        active[0]!.gid,
      );
      expect(files.map((file) => [file.index, file.selected])).toEqual([
        ['1', 'true'],
        ['2', 'false'],
        ['3', 'true'],
      ]);
      expect(queue.get(jobId).output?.path).toBe(join(downloadDir, 'Cours'));
      queue.cancel(jobId);
      await waitFor(() => statusOf(jobId) === 'canceled');
    },
  );
});
