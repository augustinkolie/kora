import {
  cookieBrowserNames,
  mediaInputSchema,
  type CookieBrowser,
  type IpcInput,
  type Job,
  type MediaAnalysis,
  type MediaInput,
} from '@app/shared';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { BinaryManager } from '../binaries/manager';
import { AppError } from '../errors';
import { ensureDirectory, rememberDirectory } from '../jobs/directories';
import type { ProcessRunner } from '../jobs/process-runner';
import { JobFailure, type JobContext, type JobExecutor, type JobQueue } from '../jobs/queue';
import type { Logger } from '../logger';
import { runProcess } from '../process';
import type { SettingsService } from '../settings';
import { installedBrowsers } from './browsers';
import { analyzeArgs, downloadArgs, EXIT_MAX_DOWNLOADS } from './args';
import { mediaFailure } from './errors';
import {
  formatKey,
  formatsWithoutSize,
  normalizeInfo,
  type YtFormat,
  type YtInfo,
} from './formats';
import { MediaProgressParser } from './progress';

/** Taille d'un fichier distant (requête `HEAD`), `null` si le serveur ne la donne pas. */
export type SizeProbe = (
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) => Promise<number | null>;

export interface MediaServiceOptions {
  queue: JobQueue;
  settings: SettingsService;
  runner: ProcessRunner;
  /** yt-dlp et FFmpeg, installés à la demande (§5). */
  binaries: Promise<BinaryManager>;
  aria2Path: string;
  /** `userData/cache/yt-dlp` : cache de yt-dlp (signatures des sites). */
  cacheDir: string;
  /** `userData/media` : fichiers de travail des tâches (chemin final écrit par yt-dlp). */
  workDir: string;
  system: { notifyCompleted: (job: Job) => void };
  logger?: Logger;
  probeSize?: SizeProbe;
  /** Droits de l'offre (§10.1) : éléments d'une playlist ajoutés en une fois. */
  entitlements?: { assertPlaylist: (count: number) => void };
  /** Limite de vitesse effective (connexion mesurée comprise, §7.8) ; réglage sinon. */
  speedLimit?: () => number;
  /** Détection des navigateurs installés (injectable pour les tests). */
  installedBrowsers?: () => CookieBrowser[];
  /** Durée maximale d'une analyse. */
  analyzeTimeoutMs?: number;
}

/** Vidéos téléchargées en même temps (chacune utilise aria2 puis FFmpeg). */
export const MEDIA_CONCURRENCY = 2;
const PROBE_TIMEOUT_MS = 8000;
/** Les liens de flux d'une analyse restent valables quelques heures (YouTube : ~6 h). */
const INFO_MAX_AGE_MS = 60 * 60 * 1000;
const INFO_CACHE_MAX = 20;
const PROBE_PARALLEL = 6;

/** `HEAD`, puis à défaut une plage d'un octet (serveurs qui refusent `HEAD`). */
export const httpSizeProbe: SizeProbe = async (url, headers, signal) => {
  const head = await fetch(url, { method: 'HEAD', headers, signal, redirect: 'follow' });
  const length = Number(head.headers.get('content-length'));
  if (head.ok && length > 0) return length;
  const ranged = await fetch(url, {
    headers: { ...headers, Range: 'bytes=0-0' },
    signal,
    redirect: 'follow',
  });
  await ranged.body?.cancel();
  const total = /\/(\d+)$/.exec(ranged.headers.get('content-range') ?? '')?.[1];
  return total ? Number(total) : null;
};

/**
 * Module Médias (§7.2) : analyse d'un lien par yt-dlp, puis une tâche par vidéo. yt-dlp confie
 * les flux HTTP à aria2 (segments, reprise) et la fusion vidéo + audio à FFmpeg.
 */
export class MediaService {
  private readonly analyses = new Map<string, AbortController>();
  /** Résultats récents de `-J` par lien, réutilisés au téléchargement (pas de seconde interrogation). */
  private readonly infos = new Map<string, { json: string; at: number }>();

  constructor(private readonly options: MediaServiceOptions) {}

  readonly executor: JobExecutor = {
    concurrency: () => MEDIA_CONCURRENCY,
    network: true,
    run: (job, context) => this.runDownload(job, context),
  };

  async analyze(url: string): Promise<MediaAnalysis> {
    const ytdlp = await this.tool('yt-dlp');
    this.analyses.get(url)?.abort();
    const controller = new AbortController();
    this.analyses.set(url, controller);
    const timeout = setTimeout(() => controller.abort(), this.options.analyzeTimeoutMs ?? 90_000);
    try {
      await mkdir(this.options.cacheDir, { recursive: true });
      const stdout: string[] = [];
      const stderr: string[] = [];
      const result = await runProcess(
        ytdlp,
        analyzeArgs(url, this.options.cacheDir, this.browser()),
        {
          signal: controller.signal,
          onLine: (line, stream) => (stream === 'stdout' ? stdout : stderr).push(line),
        },
      );
      if (result.aborted) {
        throw new AppError(
          'NETWORK',
          'L’analyse a pris trop de temps. Vérifiez votre connexion puis réessayez.',
        );
      }
      let info: YtInfo | undefined;
      try {
        info = JSON.parse(stdout.join('')) as YtInfo;
      } catch {
        info = undefined;
      }
      if (result.code !== 0 || !info) {
        const failure = mediaFailure(stderr.slice(-20), this.browserName());
        this.options.logger?.warn('Analyse impossible', {
          code: result.code,
          stderr: stderr.slice(-5),
        });
        throw new AppError(failure.ipcCode, failure.message);
      }
      if (info._type !== 'playlist') this.rememberInfo(url, stdout.join(''));
      const sizes = await this.probeSizes(formatsWithoutSize(info), controller.signal);
      return normalizeInfo(info, url, sizes);
    } finally {
      clearTimeout(timeout);
      if (this.analyses.get(url) === controller) this.analyses.delete(url);
    }
  }

  cancelAnalysis(url: string): void {
    this.analyses.get(url)?.abort();
  }

  async add({ items, dir, choice }: IpcInput<'media:add'>): Promise<{ jobIds: string[] }> {
    this.options.entitlements?.assertPlaylist(items.length);
    const target = await ensureDirectory(dir);
    const jobs = this.options.queue.enqueueMany(
      items.map((item) => {
        const input: MediaInput = { url: item.url, dir: target, choice };
        return { module: 'media' as const, title: item.title, input };
      }),
    );
    rememberDirectory(this.options.settings, target, [choice.kind === 'audio' ? 'audio' : 'video']);
    return { jobIds: jobs.map((job) => job.id) };
  }

  private async runDownload(job: Job, context: JobContext): Promise<Job['output']> {
    const input = this.inputOf(job);
    let ytdlp: string;
    let ffmpeg: string;
    try {
      ytdlp = await this.tool('yt-dlp');
      ffmpeg = await this.tool('ffmpeg', 'ffmpeg');
    } catch {
      throw new JobFailure(
        'BINARY_MISSING',
        'yt-dlp et FFmpeg sont nécessaires : installez-les depuis le module Médias.',
      );
    }
    await mkdir(this.options.workDir, { recursive: true });
    await mkdir(this.options.cacheDir, { recursive: true });
    const pathFile = join(this.options.workDir, `${job.id}.path`);
    await rm(pathFile, { force: true });

    const infoFile = join(this.options.workDir, `${job.id}.info.json`);
    const info = this.freshInfo(input.url);
    if (info) await writeFile(infoFile, info);
    const run = (fromInfo: boolean) => {
      const parser = new MediaProgressParser((paths) => context.setOutput({ paths: [...paths] }));
      return this.options.runner.run({
        command: ytdlp,
        args: downloadArgs({
          url: input.url,
          choice: input.choice,
          dir: input.dir,
          cacheDir: this.options.cacheDir,
          aria2Path: this.options.aria2Path,
          ffmpegDir: dirname(ffmpeg),
          pathFile,
          speedLimit: this.options.speedLimit?.() ?? this.options.settings.get().speedLimit,
          browser: this.browser(),
          ...(fromInfo ? { infoJson: infoFile } : {}),
        }),
        parser: (line, stream) => (stream === 'stdout' ? parser.parse(line) : undefined),
        onProgress: context.reportProgress,
        signal: context.signal,
      });
    };
    let result = await run(info !== undefined);
    if (info) {
      await rm(infoFile, { force: true });
      // Échec = aucun fichier final, quel que soit le code de sortie.
      if (!result.aborted && !(await this.finalPath(pathFile))) {
        // Liens de l'analyse expirés ou refusés : nouvel essai depuis la page de la vidéo.
        this.infos.delete(input.url);
        this.options.logger?.info('Résultat de l’analyse inutilisable, nouvel essai', {
          jobId: job.id,
          stderr: result.stderrTail.slice(-2),
        });
        result = await run(false);
      }
    }
    // Pause ou annulation : les fichiers partiels restent (`.part` et `.aria2`) pour la reprise.
    if (result.aborted) return undefined;

    const path = await this.finalPath(pathFile);
    if ((result.code !== 0 && result.code !== EXIT_MAX_DOWNLOADS) || !path) {
      const failure = mediaFailure(result.stderrTail, this.browserName());
      this.options.logger?.warn('Téléchargement média en échec', {
        jobId: job.id,
        code: result.code,
        stderr: result.stderrTail.slice(-5),
      });
      throw new JobFailure(failure.code, failure.message);
    }
    await rm(pathFile, { force: true });
    if (this.options.settings.get().notifyOnComplete) this.options.system.notifyCompleted(job);
    return { path };
  }

  private rememberInfo(url: string, json: string): void {
    this.infos.delete(url);
    this.infos.set(url, { json, at: Date.now() });
    // Quelques analyses récentes suffisent (une boîte de choix à la fois).
    while (this.infos.size > INFO_CACHE_MAX) {
      const oldest = this.infos.keys().next().value;
      if (oldest === undefined) break;
      this.infos.delete(oldest);
    }
  }

  private freshInfo(url: string): string | undefined {
    const entry = this.infos.get(url);
    if (!entry || Date.now() - entry.at > INFO_MAX_AGE_MS) return undefined;
    return entry.json;
  }

  /** Dernière ligne du fichier écrit par `--print-to-file after_move:filepath`. */
  private async finalPath(pathFile: string): Promise<string | undefined> {
    try {
      const lines = (await readFile(pathFile, 'utf8')).split(/\r?\n/).filter(Boolean);
      return lines.at(-1);
    } catch {
      return undefined;
    }
  }

  private async probeSizes(formats: YtFormat[], signal: AbortSignal): Promise<Map<string, number>> {
    const sizes = new Map<string, number>();
    if (formats.length === 0) return sizes;
    const probe = this.options.probeSize ?? httpSizeProbe;
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(PROBE_TIMEOUT_MS)]);
    const queue = [...formats];
    const worker = async () => {
      for (let format = queue.shift(); format; format = queue.shift()) {
        try {
          const size = await probe(format.url ?? '', format.http_headers ?? {}, timeout);
          if (size) sizes.set(formatKey(format), size);
        } catch {
          // Taille inconnue : la qualité reste proposée, sans taille.
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PROBE_PARALLEL, formats.length) }, worker));
    return sizes;
  }

  /** Navigateurs installés dont la session peut être proposée. */
  browsers(): CookieBrowser[] {
    return (this.options.installedBrowsers ?? installedBrowsers)();
  }

  private browser(): CookieBrowser | null {
    return this.options.settings.get().mediaCookiesBrowser;
  }

  private browserName(): string | undefined {
    const browser = this.browser();
    return browser ? cookieBrowserNames[browser] : undefined;
  }

  private async tool(name: 'yt-dlp' | 'ffmpeg', executable?: string): Promise<string> {
    const manager = await this.options.binaries;
    return manager.executablePath(name, executable);
  }

  private inputOf(job: Job): MediaInput {
    const parsed = mediaInputSchema.safeParse(job.input);
    if (!parsed.success) throw new JobFailure('VALIDATION', 'Tâche illisible.');
    return parsed.data;
  }
}
