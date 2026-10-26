import {
  conversionInputSchema,
  formatPresets,
  type ConversionInput,
  type IpcInput,
  type Job,
  type MediaProbe,
} from '@app/shared';
import { existsSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import type { BinaryManager } from '../binaries/manager';
import { ensureDirectory, rememberDirectory } from '../jobs/directories';
import type { GrantedFiles } from '../jobs/granted-files';
import type { ProcessRunner } from '../jobs/process-runner';
import { JobFailure, type JobContext, type JobExecutor, type JobQueue } from '../jobs/queue';
import type { Logger } from '../logger';
import type { SettingsService } from '../settings';
import { conversionArgs } from './args';
import { probeFile } from './probe';
import { runFfmpegToFile } from './run';

export interface ConverterServiceOptions {
  queue: JobQueue;
  settings: SettingsService;
  runner: ProcessRunner;
  /** FFmpeg et FFprobe, installés à la demande (§5). */
  binaries: Promise<BinaryManager>;
  grants: GrantedFiles;
  /** Droits de l'offre (§10.1) : conversions et découpes du mois. */
  entitlements?: { consumeConversions: (count: number) => void };
  /** Mode PC modeste effectif (§8). */
  isModest: () => boolean;
  system: {
    notifyCompleted: (job: Job) => void;
  };
  logger?: Logger;
}

const PROBE_PARALLEL = 4;

/** Nom libre dans `dir` : « nom.ext », sinon « nom (1).ext »… jamais le fichier d'origine. */
export function uniqueOutputPath(
  dir: string,
  source: string,
  ext: string,
  base: string = basename(source, extname(source)),
): string {
  for (let index = 0; ; index += 1) {
    const name = index === 0 ? `${base}.${ext}` : `${base} (${index}).${ext}`;
    const path = join(dir, name);
    const taken = existsSync(path) || existsSync(`${path}.part`);
    if (!taken && path.toLowerCase() !== source.toLowerCase()) return path;
  }
}

/**
 * Module Conversion (§7.3) : fichiers lus par `ffprobe`, puis une tâche FFmpeg par fichier avec
 * un préréglage (format + qualité). Le fichier produit est écrit en `.part` puis renommé.
 */
export class ConverterService {
  constructor(private readonly options: ConverterServiceOptions) {}

  readonly executor: JobExecutor = {
    // §8 : une seule conversion à la fois sur PC modeste.
    concurrency: () => (this.options.isModest() ? 1 : 2),
    run: (job, context) => this.runConversion(job, context),
  };

  async inspect(paths: readonly string[]): Promise<MediaProbe[]> {
    this.options.grants.assert(paths);
    const ffprobe = await this.tool('ffprobe');
    const results: MediaProbe[] = new Array<MediaProbe>(paths.length);
    let next = 0;
    const worker = async () => {
      for (let index = next++; index < paths.length; index = next++) {
        results[index] = await probeFile(ffprobe, paths[index] as string);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PROBE_PARALLEL, paths.length) }, worker));
    return results;
  }

  async add({
    paths,
    format,
    quality,
    dir,
  }: IpcInput<'converter:add'>): Promise<{ jobIds: string[] }> {
    this.options.grants.assert(paths);
    const target = dir === null ? undefined : await ensureDirectory(dir);
    this.options.entitlements?.consumeConversions(paths.length);
    const label = format.toUpperCase();
    const jobs = this.options.queue.enqueueMany(
      paths.map((source) => {
        const input: ConversionInput = {
          source,
          format,
          quality,
          ...(target ? { dir: target } : {}),
        };
        return { module: 'converter' as const, title: `${basename(source)} → ${label}`, input };
      }),
    );
    if (target) {
      rememberDirectory(this.options.settings, target, [formatPresets[format].kind]);
    }
    return { jobIds: jobs.map((job) => job.id) };
  }

  private async runConversion(job: Job, context: JobContext): Promise<Job['output']> {
    const input = this.inputOf(job);
    let ffmpeg: string;
    let ffprobe: string;
    try {
      ffmpeg = await this.tool('ffmpeg');
      ffprobe = await this.tool('ffprobe');
    } catch {
      throw new JobFailure(
        'BINARY_MISSING',
        'FFmpeg est nécessaire : installez-le depuis le module Convertir.',
      );
    }
    if (!existsSync(input.source)) {
      throw new JobFailure('NOT_FOUND', 'Le fichier d’origine n’existe plus.');
    }
    const source = await probeFile(ffprobe, input.source);
    if (source.error) throw new JobFailure('INVALID', source.error);
    const preset = formatPresets[input.format];
    if (preset.kind === 'video' && !source.video) {
      throw new JobFailure('NO_VIDEO', 'Ce fichier ne contient pas de vidéo.');
    }
    if (preset.kind === 'audio' && !source.audio) {
      throw new JobFailure('NO_AUDIO', 'Ce fichier ne contient pas d’audio à convertir.');
    }

    // Même fichier de destination qu'au premier essai (pause, relance), tant qu'il n'existe pas.
    const dir = input.dir ?? dirname(input.source);
    const known = job.output?.path;
    const output =
      known && !existsSync(known) ? known : uniqueOutputPath(dir, input.source, preset.ext);
    context.setOutput({ path: output });
    const produced = await runFfmpegToFile({
      runner: this.options.runner,
      ffmpeg,
      args: (temporary) =>
        conversionArgs({
          source: input.source,
          output: temporary,
          format: input.format,
          quality: input.quality,
          sourceHeight: source.video?.height ?? null,
          modest: this.options.isModest(),
        }),
      output,
      duration: source.duration,
      context,
      jobId: job.id,
      ...(this.options.logger ? { logger: this.options.logger } : {}),
    });
    if (!produced) return undefined;
    if (this.options.settings.get().notifyOnComplete) this.options.system.notifyCompleted(job);
    return { path: produced };
  }

  private async tool(executable: 'ffmpeg' | 'ffprobe'): Promise<string> {
    const manager = await this.options.binaries;
    return manager.executablePath('ffmpeg', executable);
  }

  private inputOf(job: Job): ConversionInput {
    const parsed = conversionInputSchema.safeParse(job.input);
    if (!parsed.success) throw new JobFailure('VALIDATION', 'Tâche illisible.');
    return parsed.data;
  }
}
