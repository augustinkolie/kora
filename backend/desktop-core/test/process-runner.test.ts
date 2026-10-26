import type { Job, JobProgress } from '@app/shared';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { processInfos, ProcessRegistry } from '../src/core/jobs/process-registry';
import { ProcessRunner } from '../src/core/jobs/process-runner';
import { JobFailure } from '../src/core/jobs/queue';
import { createTestCounterExecutor, parseCounterLine } from '../src/core/jobs/test-counter';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'runner-test-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function counterJob(progress?: number, failAt?: number): Job {
  return {
    id: 'job',
    module: 'test',
    status: 'running',
    priority: 'normal',
    title: 'compteur',
    input: { durationMs: 1000, ...(failAt ? { failAt } : {}) },
    createdAt: 0,
    ...(progress !== undefined ? { progress: { ratio: progress } } : {}),
  };
}

/** Contexte de tâche minimal pour appeler un exécuteur directement. */
function context(signal: AbortSignal, reportProgress: (progress: JobProgress) => void) {
  return { signal, reportProgress, setTitle: () => {}, setOutput: () => {} };
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('ProcessRunner', () => {
  it('lit la sortie ligne à ligne, applique le parser, garde la fin de stderr', async () => {
    const progress: JobProgress[] = [];
    const result = await new ProcessRunner().run({
      command: process.execPath,
      args: [
        '-e',
        "console.log('progress 10'); console.log('x'); console.error('attention'); console.log('progress 20')",
      ],
      parser: parseCounterLine,
      onProgress: (p) => progress.push(p),
    });
    expect(result).toEqual({ code: 0, aborted: false, stderrTail: ['attention'] });
    expect(progress).toEqual([{ ratio: 0.1 }, { ratio: 0.2 }]);
  });

  it('n’utilise jamais de shell : les métacaractères restent des arguments', async () => {
    const lines: string[] = [];
    await new ProcessRunner().run({
      command: process.execPath,
      args: ['-e', 'console.log(process.argv.slice(1).join("|"))', 'a & echo pirate', '$(whoami)'],
      parser: (line) => {
        lines.push(line);
        return undefined;
      },
    });
    expect(lines).toEqual(['a & echo pirate|$(whoami)']);
  });

  it('inscrit le processus au registre pendant son exécution, l’en retire à la fin', async () => {
    const registryFile = join(dir, 'processes.json');
    const registry = new ProcessRegistry(registryFile);
    const controller = new AbortController();
    const read = () => JSON.parse(readFileSync(registryFile, 'utf8')) as Array<{ pid: number }>;
    let during: Array<{ pid: number }> = [];
    const run = new ProcessRunner(registry).run({
      command: process.execPath,
      args: ['-e', "console.log('progress 1'); setTimeout(() => {}, 30000)"],
      parser: parseCounterLine,
      onProgress: () => {
        during = read();
        controller.abort();
      },
      signal: controller.signal,
    });
    expect((await run).aborted).toBe(true);
    expect(during).toHaveLength(1);
    expect(alive(during[0]!.pid)).toBe(false);
    expect(read()).toEqual([]);
  });
});

describe('compteur de test (processus réel)', () => {
  const executor = createTestCounterExecutor(new ProcessRunner());

  it('compte jusqu’à 100 en publiant sa progression', async () => {
    const progress: JobProgress[] = [];
    await executor.run(
      counterJob(),
      context(new AbortController().signal, (p) => progress.push(p)),
    );
    expect(progress).toHaveLength(100);
    expect(progress.at(-1)).toEqual({ ratio: 1 });
  });

  it('reprend au pourcentage enregistré', async () => {
    const progress: JobProgress[] = [];
    await executor.run(
      counterJob(0.6),
      context(new AbortController().signal, (p) => progress.push(p)),
    );
    expect(progress[0]).toEqual({ ratio: 0.61 });
    expect(progress).toHaveLength(40);
  });

  it('s’arrête à l’interruption (pause ou annulation)', async () => {
    const controller = new AbortController();
    const progress: JobProgress[] = [];
    const run = executor.run(
      counterJob(),
      context(controller.signal, (p) => {
        progress.push(p);
        if (p.ratio >= 0.1) controller.abort();
      }),
    );
    await run;
    const count = progress.length;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(count).toBeLessThan(100);
    expect(progress.length).toBe(count);
  });

  it('échec du processus : JobFailure avec la dernière ligne d’erreur', async () => {
    await expect(
      executor.run(
        counterJob(undefined, 5),
        context(new AbortController().signal, () => {}),
      ),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof JobFailure && /code 3 : échec simulé à 5 %/.test(error.message),
    );
  });
});

describe('ProcessRegistry', () => {
  // Inventaire par PowerShell sous Windows : plusieurs secondes sur une machine chargée.
  it(
    'arrête au démarrage un processus orphelin de la session précédente',
    { timeout: 20_000 },
    async () => {
      const file = join(dir, 'processes.json');
      const orphan = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], {
        stdio: 'ignore',
      });
      await new Promise((resolve) => orphan.once('spawn', resolve));
      new ProcessRegistry(file).register(orphan.pid!, process.execPath);

      // Nouvelle session : le registre relu identifie (nom + heure de démarrage) et arrête l'orphelin.
      expect(await new ProcessRegistry(file).cleanupOrphans()).toBe(1);
      await new Promise((resolve) => orphan.once('exit', resolve));
      expect(alive(orphan.pid!)).toBe(false);
    },
  );

  it('un processus déjà disparu dans la liste n’empêche pas d’arrêter les autres orphelins', async () => {
    const file = join(dir, 'processes.json');
    const orphan = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], {
      stdio: 'ignore',
    });
    await new Promise((resolve) => orphan.once('spawn', resolve));
    const previous = new ProcessRegistry(file);
    previous.register(999_999_999, process.execPath);
    previous.register(orphan.pid!, process.execPath);
    expect(await new ProcessRegistry(file).cleanupOrphans()).toBe(1);
    await new Promise((resolve) => orphan.once('exit', resolve));
  });

  it('ne tue jamais un processus au nom différent', async () => {
    const file = join(dir, 'processes.json');
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], {
      stdio: 'ignore',
    });
    await new Promise((resolve) => other.once('spawn', resolve));
    new ProcessRegistry(file).register(other.pid!, 'ffmpeg.exe');
    expect(await new ProcessRegistry(file).cleanupOrphans()).toBe(0);
    expect(alive(other.pid!)).toBe(true);
    other.kill();
  });

  it('ne tue jamais un PID réutilisé par un processus du même nom démarré plus tard', async () => {
    const file = join(dir, 'processes.json');
    const later = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], {
      stdio: 'ignore',
    });
    await new Promise((resolve) => later.once('spawn', resolve));
    // Inscription d'un ancien processus (il y a 10 s) dont le PID aurait été réattribué.
    writeFileSync(
      file,
      JSON.stringify([
        { pid: later.pid, image: basename(process.execPath), startedAt: Date.now() - 10_000 },
      ]),
    );
    expect(await new ProcessRegistry(file).cleanupOrphans()).toBe(0);
    expect(alive(later.pid!)).toBe(true);
    later.kill();
  });

  it('processInfos : nom et heure de démarrage des processus vivants uniquement', async () => {
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], {
      stdio: 'ignore',
    });
    await new Promise((resolve) => child.once('spawn', resolve));
    const spawnedAt = Date.now();
    const infos = await processInfos([child.pid!, 999_999_999]);
    child.kill();
    const info = infos.get(child.pid!);
    expect(info?.image.toLowerCase()).toBe(basename(process.execPath).toLowerCase().slice(0, 15));
    expect(Math.abs(info!.startTime - spawnedAt)).toBeLessThan(3000);
    expect(infos.has(999_999_999)).toBe(false);
  });
});
