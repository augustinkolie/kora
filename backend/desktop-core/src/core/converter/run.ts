import { rename, rm, stat } from 'node:fs/promises';
import type { ProcessRunner } from '../jobs/process-runner';
import { JobFailure, type JobContext } from '../jobs/queue';
import type { Logger } from '../logger';
import { conversionFailure } from './errors';
import { FfmpegProgressParser } from './progress';

export interface FfmpegToFileOptions {
  runner: ProcessRunner;
  ffmpeg: string;
  /** Arguments de FFmpeg, écrivant dans `temporary` (`-progress pipe:1 -nostats` inclus). */
  args: (temporary: string) => string[];
  /** Fichier final, écrit en `<output>.part` puis renommé. */
  output: string;
  /** Durée produite attendue (secondes), pour la progression. */
  duration: number | null;
  context: JobContext;
  jobId: string;
  logger?: Logger;
}

/**
 * Exécute FFmpeg pour une tâche qui produit un fichier (Conversion, Découpage) : progression lue
 * sur la sortie standard, fichier temporaire supprimé si la tâche est arrêtée ou échoue (un
 * encodage ne reprend pas en cours de route), renommé seulement une fois complet.
 * Renvoie le chemin produit, ou `undefined` si la tâche a été arrêtée.
 */
export async function runFfmpegToFile(options: FfmpegToFileOptions): Promise<string | undefined> {
  const temporary = `${options.output}.part`;
  const parser = new FfmpegProgressParser(options.duration);
  const result = await options.runner.run({
    command: options.ffmpeg,
    args: options.args(temporary),
    parser: (line, stream) => (stream === 'stdout' ? parser.parse(line) : undefined),
    onProgress: options.context.reportProgress,
    signal: options.context.signal,
  });
  if (result.aborted || result.code !== 0) {
    await rm(temporary, { force: true });
    if (result.aborted) return undefined;
    const failure = conversionFailure(result.stderrTail);
    options.logger?.warn('FFmpeg en échec', {
      jobId: options.jobId,
      code: result.code,
      stderr: result.stderrTail.slice(-5),
    });
    throw new JobFailure(failure.code, failure.message);
  }
  await rename(temporary, options.output);
  const size = (await stat(options.output)).size;
  options.context.reportProgress({ ratio: 1, bytesDone: size, bytesTotal: size });
  return options.output;
}
