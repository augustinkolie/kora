import {
  formatTimecode,
  trimInputSchema,
  type IpcInput,
  type Job,
  type TrimInput,
  type TrimmerMedia,
} from '@app/shared';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { BinaryManager } from '../binaries/manager';
import { conversionArgs } from '../converter/args';
import { probeFile } from '../converter/probe';
import { runFfmpegToFile } from '../converter/run';
import { uniqueOutputPath } from '../converter/service';
import { AppError } from '../errors';
import { ensureDirectory, rememberDirectory } from '../jobs/directories';
import type { GrantedFiles } from '../jobs/granted-files';
import type { ProcessRunner } from '../jobs/process-runner';
import { JobFailure, type JobContext, type JobExecutor, type JobQueue } from '../jobs/queue';
import type { Logger } from '../logger';
import { runProcess } from '../process';
import type { SettingsService } from '../settings';
import { fastTrimArgs, trimBaseName, trimOutput } from './args';
import { thumbnailFile, type MediaRegistry } from './registry';
import { computeWaveform } from './waveform';

export interface TrimmerServiceOptions {
  queue: JobQueue;
  settings: SettingsService;
  runner: ProcessRunner;
  binaries: Promise<BinaryManager>;
  grants: GrantedFiles;
  registry: MediaRegistry;
  /** `userData/cache/trimmer` : miniatures et formes d'onde, reconstructibles. */
  cacheDir: string;
  isModest: () => boolean;
  /** Droits de l'offre (§10.1) : une découpe compte comme une conversion du mois. */
  entitlements?: { consumeConversions: (count: number) => void };
  system: { notifyCompleted: (job: Job) => void };
  logger?: Logger;
}

const THUMBNAILS = { normal: { count: 40, height: 54 }, modest: { count: 24, height: 36 } };
const THUMBNAIL_PARALLEL = 3;
/** Fin demandée au-delà de la durée réelle tolérée (arrondis de l'affichage). */
const END_TOLERANCE = 0.5;

/** Positions des miniatures : au milieu de `count` intervalles égaux. */
export function thumbnailTimes(duration: number, count: number): number[] {
  const total = Math.max(1, Math.min(count, Math.floor(duration)));
  return Array.from(
    { length: total },
    (_, index) => Math.round(((index + 0.5) * duration * 100) / total) / 100,
  );
}

/**
 * Une miniature. Rapide : seules les images clés sont décodées (sans décoder tout le fichier).
 * Sinon (vidéo avec très peu d'images clés) : décodage depuis l'image clé précédente.
 */
export function thumbnailArgs(
  source: string,
  time: number,
  height: number,
  output: string,
  keyframesOnly = true,
) {
  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-v',
    'error',
    ...(keyframesOnly ? ['-skip_frame', 'nokey'] : []),
    '-ss',
    time.toFixed(2),
    '-i',
    source,
    '-frames:v',
    '1',
    '-vf',
    `scale=-2:${height}`,
    '-q:v',
    '5',
    output,
  ];
}

/**
 * Module Découpage (§7.4) : lecture du fichier par le protocole `<id>-media://`, timeline
 * (miniatures et forme d'onde en cache), export rapide (`-c copy`) ou précis (réencodage).
 */
export class TrimmerService {
  constructor(private readonly options: TrimmerServiceOptions) {}

  readonly executor: JobExecutor = {
    concurrency: () => (this.options.isModest() ? 1 : 2),
    run: (job, context) => this.runTrim(job, context),
  };

  async open(path: string): Promise<TrimmerMedia> {
    this.options.grants.assert([path]);
    const probe = await probeFile(await this.tool('ffprobe'), path);
    if (probe.error) throw new AppError('VALIDATION', probe.error);
    return { probe, url: this.options.registry.fileUrl(path) };
  }

  async thumbnails(path: string): Promise<{ thumbnails: { time: number; url: string }[] }> {
    this.options.grants.assert([path]);
    const ffprobe = await this.tool('ffprobe');
    const probe = await probeFile(ffprobe, path);
    if (!probe.video || !probe.duration) return { thumbnails: [] };
    const { count, height } = this.options.isModest() ? THUMBNAILS.modest : THUMBNAILS.normal;
    const dir = join(await this.cacheFor(path), `thumbs-${height}`);
    const times = thumbnailTimes(probe.duration, count);
    const done = join(dir, 'done.json');
    if (!existsSync(done)) {
      const ffmpeg = await this.tool('ffmpeg');
      await mkdir(dir, { recursive: true });
      let next = 0;
      const worker = async () => {
        for (let index = next++; index < times.length; index = next++) {
          const output = join(dir, thumbnailFile(index));
          const time = times[index] as number;
          for (const keyframesOnly of [true, false]) {
            const result = await runProcess(
              ffmpeg,
              thumbnailArgs(path, time, height, output, keyframesOnly),
            );
            if (result.code === 0 && existsSync(output)) break;
            await rm(output, { force: true });
          }
        }
      };
      await Promise.all(Array.from({ length: THUMBNAIL_PARALLEL }, worker));
      await writeFile(done, JSON.stringify({ times }));
    }
    return {
      thumbnails: times.flatMap((time, index) =>
        existsSync(join(dir, thumbnailFile(index)))
          ? [{ time, url: this.options.registry.thumbnailUrl(dir, index) }]
          : [],
      ),
    };
  }

  async waveform(path: string): Promise<{ peaks: number[] }> {
    this.options.grants.assert([path]);
    const probe = await probeFile(await this.tool('ffprobe'), path);
    if (!probe.audio) return { peaks: [] };
    const file = join(await this.cacheFor(path), 'waveform.json');
    try {
      return { peaks: JSON.parse(await readFile(file, 'utf8')) as number[] };
    } catch {
      // Pas encore en cache.
    }
    let peaks: number[];
    try {
      peaks = await computeWaveform(await this.tool('ffmpeg'), path, probe.duration);
    } catch (error) {
      this.options.logger?.warn('Forme d’onde impossible', { error });
      throw new AppError('INTERNAL', 'La forme d’onde n’a pas pu être calculée.');
    }
    await writeFile(`${file}.tmp`, JSON.stringify(peaks));
    await rename(`${file}.tmp`, file);
    return { peaks };
  }

  async add({
    source,
    start,
    end,
    mode,
    dir,
  }: IpcInput<'trimmer:add'>): Promise<{ jobId: string }> {
    this.options.grants.assert([source]);
    const target = dir === null ? undefined : await ensureDirectory(dir);
    this.options.entitlements?.consumeConversions(1);
    const input: TrimInput = { source, start, end, mode, ...(target ? { dir: target } : {}) };
    const job = this.options.queue.enqueue({
      module: 'trimmer',
      title: `${basename(source)} (${formatTimecode(start)} – ${formatTimecode(end)})`,
      input,
    });
    if (target) rememberDirectory(this.options.settings, target, ['video']);
    return { jobId: job.id };
  }

  private async runTrim(job: Job, context: JobContext): Promise<Job['output']> {
    const input = this.inputOf(job);
    let ffmpeg: string;
    let ffprobe: string;
    try {
      ffmpeg = await this.tool('ffmpeg');
      ffprobe = await this.tool('ffprobe');
    } catch {
      throw new JobFailure(
        'BINARY_MISSING',
        'FFmpeg est nécessaire : installez-le depuis le module Découper.',
      );
    }
    if (!existsSync(input.source)) {
      throw new JobFailure('NOT_FOUND', 'Le fichier d’origine n’existe plus.');
    }
    const probe = await probeFile(ffprobe, input.source);
    if (probe.error) throw new JobFailure('INVALID', probe.error);
    if (probe.duration && input.start >= probe.duration) {
      throw new JobFailure('RANGE', 'Le début de l’extrait dépasse la fin du fichier.');
    }
    if (probe.duration && input.end > probe.duration + END_TOLERANCE) {
      throw new JobFailure('RANGE', 'La fin de l’extrait dépasse la fin du fichier.');
    }
    const end = probe.duration ? Math.min(input.end, probe.duration) : input.end;
    const duration = end - input.start;

    const target = trimOutput(input.source, probe, input.mode);
    const dir = input.dir ?? dirname(input.source);
    const known = job.output?.path;
    const output =
      known && !existsSync(known)
        ? known
        : uniqueOutputPath(dir, input.source, target.ext, trimBaseName(input.source, input.start));
    context.setOutput({ path: output });

    const produced = await runFfmpegToFile({
      runner: this.options.runner,
      ffmpeg,
      args: (temporary) =>
        target.muxer
          ? fastTrimArgs({
              source: input.source,
              output: temporary,
              start: input.start,
              end,
              muxer: target.muxer,
            })
          : conversionArgs({
              source: input.source,
              output: temporary,
              format: target.format ?? 'mp4',
              quality: 'high',
              sourceHeight: probe.video?.height ?? null,
              modest: this.options.isModest(),
              range: { start: input.start, duration },
            }),
      output,
      duration,
      context,
      jobId: job.id,
      ...(this.options.logger ? { logger: this.options.logger } : {}),
    });
    if (!produced) return undefined;
    if (this.options.settings.get().notifyOnComplete) this.options.system.notifyCompleted(job);
    return { path: produced };
  }

  /** Dossier du cache propre à ce fichier (chemin, taille et date de modification). */
  private async cacheFor(path: string): Promise<string> {
    const info = await stat(path);
    const key = createHash('sha256')
      .update(`${path}\u0000${info.size}\u0000${info.mtimeMs}`)
      .digest('hex')
      .slice(0, 32);
    const dir = join(this.options.cacheDir, key);
    await mkdir(dir, { recursive: true });
    return dir;
  }

  private async tool(executable: 'ffmpeg' | 'ffprobe'): Promise<string> {
    const manager = await this.options.binaries;
    try {
      return manager.executablePath('ffmpeg', executable);
    } catch {
      throw new AppError('BINARY_MISSING', 'FFmpeg est nécessaire : installez-le d’abord.');
    }
  }

  private inputOf(job: Job): TrimInput {
    const parsed = trimInputSchema.safeParse(job.input);
    if (!parsed.success) throw new JobFailure('VALIDATION', 'Tâche illisible.');
    return parsed.data;
  }
}
