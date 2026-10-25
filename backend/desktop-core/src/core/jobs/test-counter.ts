import { z } from 'zod';
import type { ProcessRunner } from './process-runner';
import { JobFailure, type JobExecutor } from './queue';

/**
 * Tâche factice de développement (critère de fin de la Phase 2) : un vrai processus enfant qui
 * compte jusqu'à 100 et affiche `progress N`. Il reprend au pourcentage enregistré et s'arrête
 * seul si l'application disparaît (vérification du processus parent à chaque pas).
 */
export const testCounterInputSchema = z.object({
  durationMs: z.number().int().min(500).max(120_000),
  failAt: z.number().int().min(1).max(99).optional(),
});

const COUNTER_SCRIPT = `
const [from, step, failAt] = process.argv.slice(1).map(Number);
const parent = process.ppid;
let n = from;
const tick = () => {
  try { process.kill(parent, 0); } catch { process.exit(2); }
  n += 1;
  console.log('progress ' + n);
  if (failAt > 0 && n >= failAt) { console.error('échec simulé à ' + n + ' %'); process.exit(3); }
  if (n >= 100) process.exit(0);
  setTimeout(tick, step);
};
setTimeout(tick, step);
`;

export function parseCounterLine(line: string): { ratio: number } | undefined {
  const match = /^progress (\d+)$/.exec(line.trim());
  return match ? { ratio: Math.min(1, Number(match[1]) / 100) } : undefined;
}

export function createTestCounterExecutor(runner: ProcessRunner): JobExecutor {
  return {
    concurrency: () => 2,
    async run(job, { signal, reportProgress }) {
      const input = testCounterInputSchema.parse(job.input);
      const from = Math.round((job.progress?.ratio ?? 0) * 100);
      const step = Math.max(5, Math.round(input.durationMs / 100));
      const result = await runner.run({
        // Le binaire courant (Electron ou Node) exécute le script en mode Node.
        command: process.execPath,
        args: ['-e', COUNTER_SCRIPT, String(from), String(step), String(input.failAt ?? 0)],
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        parser: parseCounterLine,
        onProgress: reportProgress,
        signal,
      });
      if (result.aborted) return;
      if (result.code !== 0) {
        throw new JobFailure(
          'PROCESS_FAILED',
          `Le compteur s’est arrêté avec le code ${result.code}${result.stderrTail.length ? ` : ${result.stderrTail.at(-1)}` : ''}.`,
        );
      }
    },
  };
}
