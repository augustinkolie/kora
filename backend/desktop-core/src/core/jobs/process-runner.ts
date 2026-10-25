import type { JobProgress } from '@app/shared';
import { runProcess } from '../process';
import type { ProcessRegistry } from './process-registry';

/** Lit une ligne de sortie d'un outil et en déduit la progression (fourni par chaque module). */
export type ProgressParser = (line: string, stream: 'stdout' | 'stderr') => JobProgress | undefined;

export interface ProcessRunOptions {
  command: string;
  args: readonly string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  parser?: ProgressParser;
  onProgress?: (progress: JobProgress) => void;
  /** Arrêt propre : SIGTERM puis SIGKILL après 5 s ; `taskkill /T` sous Windows. */
  signal?: AbortSignal;
}

export interface ProcessRunResult {
  code: number | null;
  aborted: boolean;
  /** Dernières lignes de stderr, pour un message d'erreur et le journal. */
  stderrTail: string[];
}

const STDERR_TAIL = 20;

/**
 * Exécute un outil externe pour une tâche (§6) : jamais de shell, tableau d'arguments,
 * lecture ligne à ligne, parser de progression injecté, processus inscrit au registre
 * pendant son exécution.
 */
export class ProcessRunner {
  constructor(private readonly registry?: ProcessRegistry) {}

  async run(options: ProcessRunOptions): Promise<ProcessRunResult> {
    const stderrTail: string[] = [];
    const result = await runProcess(options.command, options.args, {
      ...(options.cwd ? { cwd: options.cwd } : {}),
      ...(options.env ? { env: options.env } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
      onSpawn: (pid) => this.registry?.register(pid, options.command),
      onExit: (pid) => this.registry?.unregister(pid),
      onLine: (line, stream) => {
        if (stream === 'stderr') {
          stderrTail.push(line);
          if (stderrTail.length > STDERR_TAIL) stderrTail.shift();
        }
        const progress = options.parser?.(line, stream);
        if (progress) options.onProgress?.(progress);
      },
    });
    return { code: result.code, aborted: result.aborted, stderrTail };
  }
}
