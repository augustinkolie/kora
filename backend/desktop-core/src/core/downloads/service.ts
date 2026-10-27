import type { addDownloadsInputSchema } from '@app/shared';
import {
  categoryOf,
  downloadInputSchema,
  fileNameFromUrl,
  type DownloadInput,
  type IpcInput,
  type Job,
  type TorrentInspection,
} from '@app/shared';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, normalize } from 'node:path';
import type { z } from 'zod';
import type { Aria2Daemon } from '../aria2/daemon';
import type { Aria2Rpc } from '../aria2/rpc';
import { AppError } from '../errors';
import { ensureDirectory, rememberDirectory } from '../jobs/directories';
import { JobFailure, type JobExecutor, type JobQueue } from '../jobs/queue';
import type { Logger } from '../logger';
import type { SettingsService } from '../settings';
import { downloadFailure } from './errors';
import { magnetInfoHash, parseTorrent, TorrentError, type TorrentInfo } from './torrent';
import { Aria2Tracker, type Aria2Status } from './tracker';

/**
 * API du système fournies par Electron (injectées : le service reste testable sans Electron).
 * Les actions sur les fichiers des tâches sont dans `JobFiles`, communes à tous les modules.
 */
export interface SystemApi {
  downloadsPath: () => string;
  pickDirectory: (defaultPath?: string) => Promise<string | null>;
  pickTorrentFile: () => Promise<string | null>;
  notifyCompleted: (job: Job) => void;
}

export interface DownloadsServiceOptions {
  daemon: Aria2Daemon;
  queue: JobQueue;
  settings: SettingsService;
  system: SystemApi;
  /** `userData/torrents` : copies des `.torrent` et métadonnées des magnets. */
  torrentsDir: string;
  logger?: Logger;
  /** Droits de l'offre (§10.1) : téléchargements simultanés, segments ; illimité si absent. */
  entitlements?: {
    get: () => { concurrentDownloads: number };
    segments: (requested: number) => number;
  };
  /** Délai maximal de récupération des métadonnées d'un magnet. */
  magnetTimeoutMs?: number;
}

/** Téléchargements simultanés sans droits fournis (tests) ; sinon ceux de l'offre (§10.1). */
export const DOWNLOAD_CONCURRENCY = 3;
const MAX_TORRENT_SIZE = 10 * 1024 * 1024;

const toNumber = (value: string | undefined) => Number(value ?? 0) || 0;

/** Progression d'une tâche à partir de l'état d'aria2. */
export function progressFromStatus(status: Aria2Status) {
  const total = toNumber(status.totalLength);
  const done = toNumber(status.completedLength);
  const speed = toNumber(status.downloadSpeed);
  return {
    ratio: total > 0 ? Math.min(1, done / total) : 0,
    bytesDone: done,
    bytesTotal: total,
    speed,
    ...(total > 0 && speed > 0 ? { eta: Math.round((total - done) / speed) } : {}),
  };
}

/** Chemin du résultat : dossier du torrent, ou fichier téléchargé. */
export function outputPathFromStatus(status: Aria2Status): string | undefined {
  const name = status.bittorrent?.info?.name;
  if (name && status.dir) return join(status.dir, name);
  const path = status.files?.[0]?.path;
  // aria2 renvoie des `/` sous Windows : chemin normalisé pour la plateforme.
  return path ? normalize(path) : undefined;
}

/**
 * Module Téléchargements (§7.1) : chaque lien ou torrent est une tâche de la file, exécutée
 * par le démon aria2. La file reste la seule source de vérité : après une pause, une coupure ou
 * un redémarrage d'aria2, le téléchargement est réajouté vers le même fichier et aria2 reprend
 * grâce à son fichier de contrôle `.aria2`.
 */
export class DownloadsService {
  private readonly tracker: Aria2Tracker;
  private readonly inspections = new Map<
    string,
    { info: TorrentInfo; torrentFile: string; source: string }
  >();
  private readonly magnetControllers = new Map<string, AbortController>();

  constructor(private readonly options: DownloadsServiceOptions) {
    this.tracker = new Aria2Tracker(options.daemon, options.logger);
  }

  readonly executor: JobExecutor = {
    concurrency: () => this.options.entitlements?.get().concurrentDownloads ?? DOWNLOAD_CONCURRENCY,
    network: true,
    run: (job, context) => this.runDownload(job, context),
  };

  defaultDir(): string {
    return this.options.settings.get().downloadDir ?? this.options.system.downloadsPath();
  }

  async add(input: z.output<typeof addDownloadsInputSchema>): Promise<{ jobIds: string[] }> {
    const dir = await ensureDirectory(input.dir);
    const jobs = this.options.queue.enqueueMany(
      input.urls.map((url) => {
        const fileName = input.fileName ?? fileNameFromUrl(url);
        const entry: DownloadInput = {
          kind: 'uri',
          url,
          dir,
          segments: this.options.entitlements?.segments(input.segments) ?? input.segments,
          ...(input.fileName ? { fileName: input.fileName } : {}),
          ...(input.referer ? { referer: input.referer } : {}),
        };
        return {
          module: 'downloads' as const,
          title: fileName ?? new URL(url).hostname,
          input: entry,
        };
      }),
    );
    rememberDirectory(
      this.options.settings,
      dir,
      input.urls.map((url) => categoryOf(input.fileName ?? fileNameFromUrl(url) ?? '')),
    );
    return { jobIds: jobs.map((job) => job.id) };
  }

  pickDirectory(defaultPath?: string): Promise<string | null> {
    return this.options.system.pickDirectory(defaultPath ?? this.defaultDir());
  }

  async pickTorrent(): Promise<TorrentInspection | null> {
    const path = await this.options.system.pickTorrentFile();
    if (!path) return null;
    if ((await stat(path)).size > MAX_TORRENT_SIZE) {
      throw new AppError('VALIDATION', 'Ce fichier est trop volumineux pour être un torrent.');
    }
    const data = await readFile(path);
    return this.registerInspection(data, path);
  }

  /** Récupère les métadonnées d'un magnet via aria2 (`bt-metadata-only`), puis les lit. */
  async inspectMagnet(uri: string): Promise<TorrentInspection> {
    const infoHash = magnetInfoHash(uri);
    if (!infoHash) throw new AppError('VALIDATION', 'Ce lien magnet est invalide.');
    const known = join(this.options.torrentsDir, `${infoHash}.torrent`);
    if (existsSync(known)) return this.registerInspection(await readFile(known), uri);

    const metadataDir = join(this.options.torrentsDir, 'metadata');
    await mkdir(metadataDir, { recursive: true });
    const controller = new AbortController();
    this.magnetControllers.get(uri)?.abort();
    this.magnetControllers.set(uri, controller);
    const timeout = setTimeout(() => controller.abort(), this.options.magnetTimeoutMs ?? 120_000);
    try {
      const rpc = await this.options.daemon.ready();
      const generation = this.options.daemon.generation;
      const gid = await rpc.call<string>('aria2.addUri', [uri], {
        dir: metadataDir,
        'bt-metadata-only': 'true',
        'bt-save-metadata': 'true',
        'follow-torrent': 'false',
      });
      const result = await this.tracker.track(gid, generation, {
        onUpdate: () => {},
        signal: controller.signal,
      });
      if (result.kind !== 'complete') {
        await rpc.call('aria2.forceRemove', gid).catch(() => undefined);
        throw new AppError(
          'NETWORK',
          controller.signal.aborted
            ? 'Les informations du torrent n’ont pas pu être récupérées à temps. Vérifiez le lien ou réessayez plus tard.'
            : 'Les informations du torrent n’ont pas pu être récupérées.',
        );
      }
      await rpc.call('aria2.removeDownloadResult', gid).catch(() => undefined);
      const saved = join(metadataDir, `${infoHash}.torrent`);
      return this.registerInspection(await readFile(saved), uri);
    } finally {
      clearTimeout(timeout);
      if (this.magnetControllers.get(uri) === controller) this.magnetControllers.delete(uri);
    }
  }

  cancelInspection(uri: string): void {
    this.magnetControllers.get(uri)?.abort();
  }

  async addTorrent({
    inspectionId,
    dir,
    selectFiles,
  }: IpcInput<'downloads:add-torrent'>): Promise<{ jobId: string }> {
    const inspection = this.inspections.get(inspectionId);
    if (!inspection) throw new AppError('NOT_FOUND', 'Analysez à nouveau ce torrent.');
    const indices = new Set(inspection.info.files.map((file) => file.index));
    if (selectFiles.some((index) => !indices.has(index))) {
      throw new AppError('VALIDATION', 'Sélection de fichiers invalide.');
    }
    const target = await ensureDirectory(dir);
    const all = selectFiles.length === inspection.info.files.length;
    const input: DownloadInput = {
      kind: 'torrent',
      torrentFile: inspection.torrentFile,
      source: inspection.source,
      dir: target,
      ...(all ? {} : { selectFiles: [...selectFiles].sort((a, b) => a - b) }),
    };
    const job = this.options.queue.enqueue({
      module: 'downloads',
      title: inspection.info.name,
      input,
    });
    rememberDirectory(
      this.options.settings,
      target,
      inspection.info.files.map((file) => categoryOf(file.path)),
    );
    return { jobId: job.id };
  }

  /** Applique la limite de vitesse globale (0 = illimitée). */
  async applySpeedLimit(limit: number): Promise<void> {
    if (this.options.daemon.state !== 'ready') return;
    const rpc = await this.options.daemon.ready();
    await rpc.call('aria2.changeGlobalOption', { 'max-overall-download-limit': String(limit) });
  }

  private async runDownload(
    job: Job,
    context: Parameters<JobExecutor['run']>[1],
  ): Promise<Job['output']> {
    const input = this.inputOf(job);
    let known = job.output?.path;
    for (;;) {
      let rpc;
      try {
        rpc = await this.options.daemon.ready();
      } catch {
        throw new JobFailure(
          'ARIA2_UNAVAILABLE',
          'Le moteur de téléchargement ne démarre pas. Redémarrez l’application.',
        );
      }
      if (context.signal.aborted) return undefined;
      const generation = this.options.daemon.generation;
      const gid = await this.addToAria2(rpc, input, known);

      const result = await this.tracker.track(gid, generation, {
        signal: context.signal,
        onUpdate: (status) => {
          context.reportProgress(progressFromStatus(status));
          const path = outputPathFromStatus(status);
          if (path && path !== known) {
            known = path;
            context.setOutput({ path });
            context.setTitle(basename(path));
          }
        },
      });

      if (result.kind === 'aborted') {
        // Pause ou annulation : le fichier partiel et son `.aria2` restent pour la reprise.
        await rpc.call('aria2.forceRemove', gid).catch(() => undefined);
        await this.removeResultWhenStopped(rpc, gid);
        return undefined;
      }
      if (result.kind === 'restart') continue;
      if (result.kind === 'removed') {
        throw new JobFailure('REMOVED', 'Le téléchargement a été interrompu. Relancez-le.');
      }
      await rpc.call('aria2.removeDownloadResult', gid).catch(() => undefined);
      if (result.kind === 'error') {
        const failure = downloadFailure(result.status.errorCode);
        this.options.logger?.warn('Téléchargement en échec', {
          jobId: job.id,
          errorCode: result.status.errorCode,
          errorMessage: result.status.errorMessage,
        });
        throw new JobFailure(failure.code, failure.message);
      }
      const path = outputPathFromStatus(result.status) ?? known;
      const output = path ? { path } : undefined;
      if (this.options.settings.get().notifyOnComplete) {
        this.options.system.notifyCompleted({ ...job, title: path ? basename(path) : job.title });
      }
      return output;
    }
  }

  private async addToAria2(
    rpc: Aria2Rpc,
    input: DownloadInput,
    known: string | undefined,
  ): Promise<string> {
    if (input.kind === 'uri') {
      // Reprise : même dossier et même nom de fichier que la première fois.
      const dir = known ? dirname(known) : input.dir;
      const out = known ? basename(known) : input.fileName;
      return rpc.call<string>('aria2.addUri', [input.url], {
        dir,
        split: String(input.segments),
        'max-connection-per-server': String(Math.min(16, input.segments)),
        ...(out ? { out } : {}),
        // Serveurs qui vérifient la page d'origine du lien (transmise par l'extension).
        ...(input.referer ? { referer: input.referer } : {}),
      });
    }
    let torrent: Buffer;
    try {
      torrent = await readFile(input.torrentFile);
    } catch {
      throw new JobFailure(
        'TORRENT',
        'Le fichier torrent n’est plus disponible. Ajoutez à nouveau ce torrent.',
      );
    }
    return rpc.call<string>('aria2.addTorrent', torrent.toString('base64'), [], {
      dir: input.dir,
      ...(input.selectFiles ? { 'select-file': input.selectFiles.join(',') } : {}),
    });
  }

  private async removeResultWhenStopped(rpc: Aria2Rpc, gid: string): Promise<void> {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        await rpc.call('aria2.removeDownloadResult', gid);
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
  }

  private async registerInspection(data: Buffer, source: string): Promise<TorrentInspection> {
    let info: TorrentInfo;
    try {
      info = parseTorrent(data);
    } catch (error) {
      throw new AppError(
        'VALIDATION',
        error instanceof TorrentError ? error.message : 'Fichier torrent invalide.',
      );
    }
    await mkdir(this.options.torrentsDir, { recursive: true });
    const torrentFile = join(this.options.torrentsDir, `${info.infoHash}.torrent`);
    if (!existsSync(torrentFile)) {
      const temporary = `${torrentFile}.tmp`;
      await writeFile(temporary, data);
      await rename(temporary, torrentFile);
    }
    this.inspections.set(info.infoHash, { info, torrentFile, source });
    return {
      inspectionId: info.infoHash,
      name: info.name,
      totalSize: info.totalSize,
      files: info.files,
    };
  }

  private inputOf(job: Job): DownloadInput {
    const parsed = downloadInputSchema.safeParse(job.input);
    if (!parsed.success) throw new AppError('VALIDATION', 'Téléchargement illisible.');
    return parsed.data;
  }
}
