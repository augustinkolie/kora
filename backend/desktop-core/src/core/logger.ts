import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface Logger {
  debug(message: string, data?: unknown): void;
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
  /** Logger qui préfixe chaque ligne par un domaine (`db`, `ipc`…). */
  child(scope: string): Logger;
}

export interface LoggerOptions {
  dir: string;
  fileName?: string;
  /** Taille maximale d'un fichier avant rotation. */
  maxBytes?: number;
  /** Nombre de fichiers archivés conservés (`main.log.1` … `main.log.N`). */
  maxFiles?: number;
  /** Recopie aussi sur la console (développement). */
  console?: boolean;
  now?: () => Date;
}

function serialize(data: unknown): string {
  if (data === undefined) return '';
  if (data instanceof Error)
    return ` ${JSON.stringify({ name: data.name, message: data.message, stack: data.stack })}`;
  try {
    return ` ${JSON.stringify(data)}`;
  } catch {
    return ' [non sérialisable]';
  }
}

/**
 * Journal à écriture synchrone : une ligne écrite n'est jamais perdue en cas de coupure de courant.
 * Rotation par taille, sans dépendance.
 */
export function createLogger(options: LoggerOptions): Logger {
  const {
    dir,
    fileName = 'main.log',
    maxBytes = 1024 * 1024,
    maxFiles = 5,
    now = () => new Date(),
  } = options;
  mkdirSync(dir, { recursive: true });
  const file = join(dir, fileName);
  let size = existsSync(file) ? statSync(file).size : 0;

  const rotate = () => {
    rmSync(`${file}.${maxFiles}`, { force: true });
    for (let index = maxFiles - 1; index >= 1; index -= 1) {
      const from = `${file}.${index}`;
      if (existsSync(from)) renameSync(from, `${file}.${index + 1}`);
    }
    if (existsSync(file)) renameSync(file, `${file}.1`);
    size = 0;
  };

  const write = (level: LogLevel, scope: string | undefined, message: string, data: unknown) => {
    const line = `${now().toISOString()} [${level.toUpperCase()}]${scope ? ` [${scope}]` : ''} ${message}${serialize(data)}\n`;
    const bytes = Buffer.byteLength(line);
    if (size > 0 && size + bytes > maxBytes) rotate();
    try {
      appendFileSync(file, line);
      size += bytes;
    } catch {
      // Disque plein ou fichier verrouillé : on ne fait jamais planter l'app pour un log.
    }
    if (options.console) {
      // Recopie volontaire sur la console en développement.
      // eslint-disable-next-line no-console
      const out = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
      out(line.trimEnd());
    }
  };

  const make = (scope?: string): Logger => ({
    debug: (message, data) => write('debug', scope, message, data),
    info: (message, data) => write('info', scope, message, data),
    warn: (message, data) => write('warn', scope, message, data),
    error: (message, data) => write('error', scope, message, data),
    child: (child) => make(scope ? `${scope}:${child}` : child),
  });

  return make();
}
