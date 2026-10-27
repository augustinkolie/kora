// Intégration du module Médias : vrais yt-dlp, FFmpeg et aria2, vraie file des tâches, serveur local.
import type { Job } from '@app/shared';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BinaryManager } from '../src/core/binaries/manager';
import { executableFileName } from '../src/core/binaries/platform';
import { openDatabase, type Db } from '../src/core/db';
import { AppError } from '../src/core/errors';
import { JobFiles } from '../src/core/jobs/files';
import { ProcessRunner } from '../src/core/jobs/process-runner';
import { JobQueue } from '../src/core/jobs/queue';
import { JobRepository } from '../src/core/jobs/repository';
import type { Logger } from '../src/core/logger';
import { MediaService } from '../src/core/media/service';
import { SettingsService } from '../src/core/settings';
import { dashManifest, startMediaServer, testMediaPath, testTool } from './helpers/media';
import { startTestServer } from './helpers/server';

const aria2Path = join(
  __dirname,
  '..',
  'resources',
  'bin',
  `${process.platform}-${process.arch}`,
  executableFileName('aria2c'),
);

/** Le BinaryManager réel n'est pas nécessaire : yt-dlp et FFmpeg viennent de `.cache/tools`. */
const binaries = Promise.resolve({
  executablePath: (name: 'yt-dlp' | 'ffmpeg', executable?: string) =>
    testTool(name, executable ?? name),
} as unknown as BinaryManager);

let dir: string;
let downloadDir: string;
let db: Db;
let server: Awaited<ReturnType<typeof startMediaServer>>;
let queue: JobQueue;
let service: MediaService;
let files: JobFiles;
let trashed: string[];
let notified: string[];

const waitFor = async (condition: () => boolean, timeoutMs = 60_000) => {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('délai dépassé');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};
const statusOf = (id: string) => queue.get(id).status;

/** Flux d'un fichier (codec et définition) lus par le vrai ffprobe. */
function probe(path: string): { codec_type: string; codec_name: string; height?: number }[] {
  const result = spawnSync(
    testTool('ffmpeg', 'ffprobe'),
    ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,height', '-of', 'json', path],
    { encoding: 'utf8' },
  );
  return (JSON.parse(result.stdout) as { streams: never[] }).streams;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'media-test-'));
  downloadDir = join(dir, 'Vidéos');
  db = openDatabase(join(dir, 'data.db'));
  const settings = new SettingsService(db);
  // ~320 Kio/s par connexion : un clip de 4 s arrive en ~1 s, celui de 20 s en ~6 s.
  server = await startMediaServer({ chunkSize: 16 * 1024, chunkDelayMs: 50 });
  queue = new JobQueue({
    repository: new JobRepository(db),
    onStatus: () => {},
    onProgress: () => {},
    onRemoved: () => {},
  });
  trashed = [];
  notified = [];
  service = new MediaService({
    queue,
    settings,
    runner: new ProcessRunner(),
    binaries,
    aria2Path,
    cacheDir: join(dir, 'cache', 'yt-dlp'),
    workDir: join(dir, 'media'),
    system: { notifyCompleted: (job: Job) => notified.push(job.title) },
  });
  files = new JobFiles(queue, {
    openPath: async () => '',
    showItemInFolder: () => {},
    trashItem: async (path) => {
      trashed.push(path);
      rmSync(path, { force: true });
    },
    writeClipboard: () => {},
  });
  queue.register('media', service.executor);
  queue.start({ resumeInterrupted: false });
});

afterEach(async () => {
  queue.shutdown();
  await server.close();
  await new Promise((resolve) => setTimeout(resolve, 500));
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('Médias (intégration yt-dlp + FFmpeg + aria2)', () => {
  it(
    'analyse : qualités 720p et 360p avec taille (vidéo + audio), audio MP3 / M4A',
    { timeout: 60_000 },
    async () => {
      const analysis = await service.analyze(server.url('/clip.mpd'));
      if (analysis.kind !== 'video') throw new Error('vidéo attendue');
      expect(analysis.site).toBe('Generic');
      // Tailles demandées au serveur (le manifeste DASH ne les donne pas).
      const audio = 49_992;
      expect(analysis.video.map(({ height, ext }) => ({ height, ext }))).toEqual([
        { height: 720, ext: 'mp4' },
        { height: 360, ext: 'mp4' },
      ]);
      for (const option of analysis.video) expect(option.size).toBeGreaterThan(audio);
      expect(analysis.audio.map((option) => option.format)).toEqual(['mp3', 'm4a']);
    },
  );

  it(
    'choix 720p : vidéo et audio téléchargés par aria2 puis fusionnés en MP4',
    { timeout: 120_000 },
    async () => {
      const url = server.url('/clip.mpd');
      const { jobIds } = await service.add({
        items: [{ url, title: 'Clip de test' }],
        dir: downloadDir,
        choice: { kind: 'video', height: 720 },
      });
      const id = jobIds[0] as string;
      await waitFor(() => ['completed', 'failed'].includes(statusOf(id)));
      const job = queue.get(id);
      expect(job.error).toBeUndefined();
      expect(job.status).toBe('completed');
      const path = job.output?.path ?? '';
      expect(path).toBe(join(downloadDir, 'clip [clip].mp4'));
      const streams = probe(path);
      expect(streams).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ codec_type: 'video', codec_name: 'h264', height: 720 }),
          expect.objectContaining({ codec_type: 'audio', codec_name: 'aac' }),
        ]),
      );
      // Fichiers intermédiaires supprimés par yt-dlp après la fusion.
      expect(readdirSync(downloadDir)).toEqual(['clip [clip].mp4']);
      expect(notified).toEqual(['Clip de test']);
    },
  );

  it(
    'téléchargement juste après l’analyse : le site n’est pas interrogé une seconde fois',
    { timeout: 120_000 },
    async () => {
      const url = server.url('/clip.mpd');
      await service.analyze(url);
      const { jobIds } = await service.add({
        items: [{ url, title: 'clip' }],
        dir: downloadDir,
        choice: { kind: 'video', height: 360 },
      });
      const id = jobIds[0] as string;
      await waitFor(() => ['completed', 'failed'].includes(statusOf(id)));
      expect(queue.get(id).status).toBe('completed');
      // Le manifeste (la « page » du site) n'a été lu qu'une fois : à l'analyse.
      expect(server.requestedPaths.filter((path) => path === '/clip.mpd')).toHaveLength(1);
      expect(probe(queue.get(id).output?.path ?? '').map((s) => s.height)).toContain(360);
    },
  );

  it(
    'liens de l’analyse expirés : nouvel essai depuis la page, tâche terminée',
    { timeout: 120_000 },
    async () => {
      const url = server.url('/moved.mpd');
      server.files['/moved.mpd'] = Buffer.from(dashManifest(['v720.mp4'], 4));
      await service.analyze(url);
      // Après l'analyse, le site déplace ses flux : les liens enregistrés renvoient 404.
      server.files['/v720-new.mp4'] = server.files['/v720.mp4'] as Buffer;
      server.files['/moved.mpd'] = Buffer.from(dashManifest(['v720-new.mp4'], 4));
      delete server.files['/v720.mp4'];
      const { jobIds } = await service.add({
        items: [{ url, title: 'moved' }],
        dir: downloadDir,
        choice: { kind: 'video', height: 720 },
      });
      const id = jobIds[0] as string;
      await waitFor(() => ['completed', 'failed'].includes(statusOf(id)), 100_000);
      expect(queue.get(id).error).toBeUndefined();
      expect(server.requestedPaths.filter((path) => path === '/moved.mpd')).toHaveLength(2);
      expect(server.requestedPaths).toContain('/v720-new.mp4');
    },
  );

  it(
    'titre avec emoji et ponctuation (cas réel YouTube) : fichier téléchargé et fusionné',
    { timeout: 120_000 },
    async () => {
      const name = '🚀 Node.js + Docker ： prêt #prod.mpd';
      server.files[`/${encodeURIComponent(name)}`] = server.files['/clip.mpd'] as Buffer;
      const url = server.url(`/${encodeURIComponent(name)}`);
      const { jobIds } = await service.add({
        items: [{ url, title: 'emoji' }],
        dir: downloadDir,
        choice: { kind: 'video', height: 720 },
      });
      const id = jobIds[0] as string;
      await waitFor(() => ['completed', 'failed'].includes(statusOf(id)));
      expect(queue.get(id).error).toBeUndefined();
      const path = queue.get(id).output?.path ?? '';
      expect(existsSync(path)).toBe(true);
      expect(probe(path)).toHaveLength(2);
    },
  );

  it(
    'titre avec emoji, pause pendant le téléchargement puis reprise',
    { timeout: 120_000 },
    async () => {
      const name = '🚀 Long ： prêt #prod.mpd';
      server.files[`/${encodeURIComponent(name)}`] = server.files['/long.mpd'] as Buffer;
      const { jobIds } = await service.add({
        items: [{ url: server.url(`/${encodeURIComponent(name)}`), title: 'emoji long' }],
        dir: downloadDir,
        choice: { kind: 'video', height: 720 },
      });
      const id = jobIds[0] as string;
      await waitFor(() => (queue.get(id).progress?.ratio ?? 0) > 0.15);
      queue.pause(id);
      await waitFor(() => statusOf(id) === 'paused');
      queue.resume(id);
      await waitFor(() => ['completed', 'failed'].includes(statusOf(id)), 100_000);
      expect(queue.get(id).error).toBeUndefined();
      expect(probe(queue.get(id).output?.path ?? '')).toHaveLength(2);
    },
  );

  it(
    'même vidéo en vidéo et en audio en même temps : chaque tâche a ses propres fichiers partiels',
    { timeout: 120_000 },
    async () => {
      const url = server.url('/long.mpd');
      const video = await service.add({
        items: [{ url, title: 'long vidéo' }],
        dir: downloadDir,
        choice: { kind: 'video', height: 720 },
      });
      const audio = await service.add({
        items: [{ url, title: 'long audio' }],
        dir: downloadDir,
        choice: { kind: 'audio', format: 'm4a' },
      });
      // Deux qualités de la même vidéo : même piste audio séparée à télécharger.
      const second = await service.add({
        items: [{ url: server.url('/clip.mpd'), title: 'clip 720' }],
        dir: downloadDir,
        choice: { kind: 'video', height: 720 },
      });
      const third = await service.add({
        items: [{ url: server.url('/clip.mpd'), title: 'clip 360' }],
        dir: join(downloadDir, '360'),
        choice: { kind: 'video', height: 360 },
      });
      const ids = [...video.jobIds, ...audio.jobIds, ...second.jobIds, ...third.jobIds];
      await waitFor(
        () => ids.every((id) => ['completed', 'failed'].includes(statusOf(id))),
        100_000,
      );
      for (const id of ids) expect(queue.get(id).error, id).toBeUndefined();
      expect(readdirSync(downloadDir).sort()).toEqual([
        '360',
        'clip [clip].mp4',
        'long [long].m4a',
        'long [long].mp4',
      ]);
    },
  );

  it('audio seulement : MP3', { timeout: 120_000 }, async () => {
    const { jobIds } = await service.add({
      items: [{ url: server.url('/clip.mpd'), title: 'Clip' }],
      dir: downloadDir,
      choice: { kind: 'audio', format: 'mp3' },
    });
    const id = jobIds[0] as string;
    await waitFor(() => ['completed', 'failed'].includes(statusOf(id)));
    const path = queue.get(id).output?.path ?? '';
    expect(path.endsWith('.mp3')).toBe(true);
    expect(probe(path)).toEqual([
      expect.objectContaining({ codec_type: 'audio', codec_name: 'mp3' }),
    ]);
  });

  it('playlist de 10 éléments : 10 tâches, toutes téléchargées', { timeout: 180_000 }, async () => {
    const analysis = await service.analyze(server.url('/podcast.rss'));
    if (analysis.kind !== 'playlist') throw new Error('playlist attendue');
    expect(analysis.entries).toHaveLength(10);
    const { jobIds } = await service.add({
      items: analysis.entries.map(({ url, title }) => ({ url, title })),
      dir: downloadDir,
      choice: { kind: 'audio', format: 'm4a' },
    });
    expect(jobIds).toHaveLength(10);
    expect(queue.list('media').map((job) => job.title)).toEqual(
      Array.from({ length: 10 }, (_, index) => `Épisode ${index + 1}`),
    );
    await waitFor(() => jobIds.every((id) => statusOf(id) === 'completed'), 150_000);
    expect(readdirSync(downloadDir).sort()).toHaveLength(10);
    // Nom du fichier : métadonnées du média lui-même (ici le nom du fichier audio du flux).
    expect(readdirSync(downloadDir)).toContain('ep-1 [ep-1].m4a');
  });

  it(
    'pause pendant le téléchargement, puis reprise sans recommencer',
    { timeout: 120_000 },
    async () => {
      const { jobIds } = await service.add({
        items: [{ url: server.url('/long.mpd'), title: 'Long' }],
        dir: downloadDir,
        choice: { kind: 'video', height: 720 },
      });
      const id = jobIds[0] as string;
      await waitFor(() => (queue.get(id).progress?.ratio ?? 0) > 0.15);
      queue.pause(id);
      await waitFor(() => statusOf(id) === 'paused');
      // Fichier partiel et contrôle d'aria2 conservés pour la reprise.
      const partials = queue.get(id).output?.paths ?? [];
      expect(partials.length).toBeGreaterThan(0);
      expect(existsSync(`${partials[0]}.part`)).toBe(true);
      const startsBefore = server.requestedStarts.length;
      queue.resume(id);
      await waitFor(() => statusOf(id) === 'completed', 100_000);
      // aria2 a repris le fichier vidéo au milieu (plage `bytes=<début>-` non nulle).
      expect(server.requestedStarts.slice(startsBefore).some((start) => start > 0)).toBe(true);
      expect(probe(queue.get(id).output?.path ?? '')).toHaveLength(2);
    },
  );

  it(
    'suppression d’une tâche en cours avec ses fichiers : annulée, partiels à la corbeille',
    { timeout: 120_000 },
    async () => {
      const { jobIds } = await service.add({
        items: [{ url: server.url('/long.mpd'), title: 'Long' }],
        dir: downloadDir,
        choice: { kind: 'video', height: 720 },
      });
      const id = jobIds[0] as string;
      await waitFor(() => (queue.get(id).progress?.ratio ?? 0) > 0.1);
      await files.delete({ jobId: id, deleteFile: true });
      expect(() => queue.get(id)).toThrow();
      expect(trashed.some((path) => path.endsWith('.part'))).toBe(true);
      expect(readdirSync(downloadDir).filter((name) => name.includes('.part'))).toEqual([]);
    },
  );

  it(
    'lecteur tiers intégré (iframe) : trouvé à l’analyse et au téléchargement, Referer exigé',
    { timeout: 180_000 },
    async () => {
      // Lecteur d'un autre site : sa page exige l'origine de la page qui l'intègre, son flux
      // l'adresse du lecteur (comme les vrais lecteurs). Toute autre requête est refusée (403).
      let pageOrigin = '';
      const refused: string[] = [];
      const player = await startTestServer({
        files: {
          '/embed/42?a=1&b=2': Buffer.from(
            '<!doctype html><html><head><title>Lecteur</title></head><body><video controls><source src="/media/clip.mp4" type="video/mp4"></video></body></html>',
          ),
          '/media/clip.mp4': readFileSync(testMediaPath('av-short.mp4')),
        },
        contentTypes: { '/embed/42?a=1&b=2': 'text/html; charset=utf-8' },
        chunkDelayMs: 0,
        authorize: (path, headers) => {
          const ok = path.startsWith('/embed/')
            ? headers.referer === `${pageOrigin}/`
            : (headers.referer ?? '').startsWith(player.url('/embed/'));
          if (!ok) refused.push(path);
          return ok;
        },
      });
      const site = await startTestServer({
        files: {
          '/article.html': Buffer.from(
            `<!doctype html><html><head><title>Article</title></head><body><h1>Article</h1>` +
              `<iframe src="https://googleads.g.doubleclick.net/pagead/ads?id=1"></iframe>` +
              `<iframe width="640" height="360" src='${player.url('/embed/42?a=1&amp;b=2').replace('http:', '')}' allowfullscreen></iframe></body></html>`,
          ),
        },
        contentTypes: { '/article.html': 'text/html; charset=utf-8' },
      });
      pageOrigin = new URL(site.url('/')).origin;
      try {
        const url = site.url('/article.html');
        const analysis = await service.analyze(url);
        if (analysis.kind !== 'video') throw new Error('vidéo attendue');
        expect(analysis.url).toBe(url);
        expect(analysis.video.length + analysis.audio.length).toBeGreaterThan(0);

        const download = async (media: MediaService, title: string) => {
          const { jobIds } = await media.add({
            items: [{ url, title }],
            dir: join(downloadDir, title),
            choice: { kind: 'video', height: 720 },
          });
          const id = jobIds[0] as string;
          await waitFor(() => ['completed', 'failed'].includes(statusOf(id)), 120_000);
          const job = queue.get(id);
          expect(job.error).toBeUndefined();
          const path = job.output?.path ?? '';
          expect(existsSync(path)).toBe(true);
          expect(probe(path).map((stream) => stream.codec_type)).toEqual(['video', 'audio']);
        };
        // Depuis la boîte de choix : résultat de l'analyse réutilisé.
        await download(service, 'analyse');
        // Sans analyse préalable (relance après redémarrage) : lecteur recherché au lancement.
        const logged: { message: string; data?: unknown }[] = [];
        const record = (message: string, data?: unknown) => logged.push({ message, data });
        const logger: Logger = {
          debug: record,
          info: record,
          warn: record,
          error: record,
          child: () => logger,
        };
        const fresh = new MediaService({
          queue,
          settings: new SettingsService(db),
          runner: new ProcessRunner(),
          binaries,
          aria2Path,
          cacheDir: join(dir, 'cache', 'yt-dlp'),
          workDir: join(dir, 'media'),
          system: { notifyCompleted: () => {} },
          logger,
        });
        queue.register('media', fresh.executor);
        await download(fresh, 'lancement');

        // Bouton de l'extension dans le cadre du lecteur : adresse du lecteur + Referer de la
        // page. Analyse directe, puis tâche relancée sans résultat d'analyse (redémarrage) :
        // le Referer est gardé avec la tâche.
        const playerUrl = player.url('/embed/42?a=1&b=2');
        const framed = await service.analyze(playerUrl, `${pageOrigin}/`);
        expect(framed.referer).toBe(`${pageOrigin}/`);
        await expect(service.analyze(playerUrl)).rejects.toBeInstanceOf(AppError);
        const restarted = new MediaService({
          queue,
          settings: new SettingsService(db),
          runner: new ProcessRunner(),
          binaries,
          aria2Path,
          cacheDir: join(dir, 'cache', 'yt-dlp'),
          workDir: join(dir, 'media'),
          system: { notifyCompleted: () => {} },
        });
        queue.register('media', restarted.executor);
        const { jobIds } = await restarted.add({
          items: [{ url: playerUrl, title: 'cadre', referer: `${pageOrigin}/` }],
          dir: join(downloadDir, 'cadre'),
          choice: { kind: 'video', height: 720 },
        });
        const id = jobIds[0] as string;
        expect(queue.get(id).input).toMatchObject({ referer: `${pageOrigin}/` });
        await waitFor(() => ['completed', 'failed'].includes(statusOf(id)), 120_000);
        expect(queue.get(id).error).toBeUndefined();
        expect(existsSync(queue.get(id).output?.path ?? '')).toBe(true);
        expect(logged.find((entry) => entry.message === 'Lecteur intégré retenu')?.data).toEqual({
          player: '127.0.0.1',
          referer: `${pageOrigin}/`,
        });
        // Les en-têtes du lecteur ont suivi jusqu'à aria2 : le flux n'a jamais été refusé.
        expect(refused.filter((path) => path.startsWith('/media/'))).toEqual([]);
        expect(
          player.requestedPaths.filter((path) => path === '/media/clip.mp4').length,
        ).toBeGreaterThan(0);
        expect(site.requestedPaths.some((path) => path.includes('doubleclick'))).toBe(false);
      } finally {
        await player.close();
        await site.close();
      }
    },
  );

  it('lien introuvable : erreur claire à l’analyse', { timeout: 60_000 }, async () => {
    const error = await service.analyze(server.url('/absent.mpd')).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).message).toBe(
      'Cette vidéo est introuvable ou n’est plus disponible.',
    );
  });
});
