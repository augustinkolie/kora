import { spawn, type ChildProcess } from 'node:child_process';

export interface RunOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  /** Appelé pour chaque ligne de stdout ou stderr (séparateurs `\n` et `\r`). */
  onLine?: (line: string, stream: 'stdout' | 'stderr') => void;
  signal?: AbortSignal;
}

export interface RunResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  /** Vrai si l'arrêt a été demandé par `signal`. */
  aborted: boolean;
}

/** Découpe un flux en lignes ; `\r` compte comme fin de ligne (affichages « en place »). */
export function createLineSplitter(onLine: (line: string) => void) {
  let buffer = '';
  return {
    push(chunk: string) {
      buffer += chunk;
      const parts = buffer.split(/\r\n|\r|\n/);
      buffer = parts.pop() ?? '';
      for (const part of parts) if (part.length > 0) onLine(part);
    },
    flush() {
      if (buffer.length > 0) onLine(buffer);
      buffer = '';
    },
  };
}

/** Arrête un processus et tous ses enfants (`taskkill /T` sous Windows). */
export function killProcessTree(child: ChildProcess): void {
  if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    }).on('error', () => child.kill());
  } else {
    child.kill('SIGTERM');
    setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }, 5000).unref();
  }
}

/**
 * Lance un exécutable avec un tableau d'arguments, jamais via un shell (§4.1),
 * et attend sa fin. Le `signal` arrête tout l'arbre de processus.
 */
export function runProcess(
  command: string,
  args: readonly string[],
  options: RunOptions = {},
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      resolve({ code: null, signal: null, aborted: true });
      return;
    }
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let aborted = false;
    const onAbort = () => {
      aborted = true;
      killProcessTree(child);
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    const splitters = (['stdout', 'stderr'] as const).map((stream) => {
      const splitter = createLineSplitter((line) => options.onLine?.(line, stream));
      child[stream].setEncoding('utf8');
      child[stream].on('data', (chunk: string) => splitter.push(chunk));
      return splitter;
    });

    child.on('error', (error) => {
      options.signal?.removeEventListener('abort', onAbort);
      reject(error);
    });
    child.on('close', (code, signal) => {
      options.signal?.removeEventListener('abort', onAbort);
      for (const splitter of splitters) splitter.flush();
      resolve({ code, signal, aborted });
    });
  });
}
