import { runProcess } from '../process';

/**
 * Téléchargement ponctuel avec aria2 en ligne de commande (Phase 1).
 * Le démon RPC permanent du module Téléchargements arrive en Phase 3.
 */

export interface Aria2Progress {
  bytesDone: number;
  bytesTotal: number;
  /** Octets par seconde. */
  speed: number;
  /** Secondes restantes, si aria2 les connaît. */
  eta?: number;
}

const UNITS: Record<string, number> = {
  B: 1,
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
  TiB: 1024 ** 4,
};

function parseSize(value: string): number | undefined {
  const match = /^([\d.]+)(B|KiB|MiB|GiB|TiB)$/.exec(value);
  if (!match) return undefined;
  const [, amount = '', unit = 'B'] = match;
  return Math.round(Number(amount) * (UNITS[unit] ?? 1));
}

/** « 1h2m3s », « 4m45s », « 56s » → secondes. */
function parseEta(value: string): number | undefined {
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!match || value.length === 0) return undefined;
  const [, h = '0', m = '0', s = '0'] = match;
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

/**
 * Lit une ligne de résumé d'aria2, par exemple :
 * `[#367cc3 4.2MiB/12MiB(33%) CN:4 DL:466KiB ETA:18s]`.
 * Renvoie `undefined` pour toute autre ligne, et tant que la taille totale est inconnue (`0B/0B`).
 */
export function parseAria2Progress(line: string): Aria2Progress | undefined {
  const match =
    /\[#[0-9a-f]+ ([\d.]+[KMGT]?i?B)\/([\d.]+[KMGT]?i?B)(?:\(\d+%\))?(?: CN:\d+)?(?: DL:([\d.]+[KMGT]?i?B))?(?: ETA:([\dhms]+))?\]/.exec(
      line,
    );
  if (!match) return undefined;
  const [, done = '', total = '', speed = '0B', eta] = match;
  const bytesDone = parseSize(done);
  const bytesTotal = parseSize(total);
  if (bytesDone === undefined || bytesTotal === undefined || bytesTotal === 0) return undefined;
  const progress: Aria2Progress = {
    bytesDone: Math.min(bytesDone, bytesTotal),
    bytesTotal,
    speed: parseSize(speed) ?? 0,
  };
  const seconds = eta ? parseEta(eta) : undefined;
  if (seconds !== undefined) progress.eta = seconds;
  return progress;
}

export type DownloadErrorCode = 'network' | 'disk-full' | 'unknown';

export class DownloadError extends Error {
  constructor(
    readonly code: DownloadErrorCode,
    message: string,
    readonly exitCode: number | null,
  ) {
    super(message);
    this.name = 'DownloadError';
  }
}

/** Codes de sortie d'aria2 (documentation « EXIT STATUS ») → erreur affichable. */
export function errorForExitCode(code: number | null): DownloadError {
  switch (code) {
    case 9:
      return new DownloadError('disk-full', 'Espace disque insuffisant.', code);
    case 2:
    case 3:
    case 6:
    case 19:
    case 22:
    case 24:
      return new DownloadError(
        'network',
        'Le serveur est injoignable ou le fichier introuvable.',
        code,
      );
    default:
      return new DownloadError(
        'unknown',
        `Échec du téléchargement (code aria2 ${code ?? 'inconnu'}).`,
        code,
      );
  }
}

export interface Aria2DownloadOptions {
  aria2Path: string;
  urls: readonly string[];
  dir: string;
  fileName: string;
  signal?: AbortSignal;
  onProgress?: (progress: Aria2Progress) => void;
  /** Délai entre deux tentatives après une coupure réseau (secondes). */
  retryWait?: number;
}

/** Arguments d'aria2 : reprise, enregistrement fréquent de l'état, aucune sortie superflue. */
export function buildAria2Args({
  urls,
  dir,
  fileName,
  retryWait = 5,
}: Aria2DownloadOptions): string[] {
  return [
    `--dir=${dir}`,
    `--out=${fileName}`,
    // Reprise : fichier partiel + fichier de contrôle `.aria2`, enregistré chaque seconde
    // pour ne presque rien perdre lors d'une coupure de courant.
    '--continue=true',
    '--auto-save-interval=1',
    '--allow-overwrite=false',
    '--auto-file-renaming=false',
    // Coupures réseau : nouvelles tentatives sans limite, jusqu'à annulation par l'utilisateur.
    '--max-tries=0',
    `--retry-wait=${retryWait}`,
    '--connect-timeout=15',
    '--timeout=30',
    '--max-connection-per-server=4',
    '--split=4',
    '--min-split-size=1M',
    process.platform === 'win32' ? '--file-allocation=none' : '--file-allocation=falloc',
    '--check-certificate=true',
    // Aucun processus orphelin si l'application est tuée.
    `--stop-with-process=${process.pid}`,
    '--summary-interval=1',
    '--show-console-readout=true',
    '--console-log-level=warn',
    '--download-result=hide',
    '--enable-color=false',
    ...urls,
  ];
}

/**
 * Télécharge un fichier (avec ses miroirs) dans `dir/fileName`. Rejette avec `DownloadError`
 * en cas d'échec ; résout `{ aborted: true }` si `signal` a interrompu le téléchargement.
 */
export async function downloadWithAria2(
  options: Aria2DownloadOptions,
): Promise<{ aborted: boolean }> {
  const result = await runProcess(options.aria2Path, buildAria2Args(options), {
    ...(options.signal ? { signal: options.signal } : {}),
    onLine: (line) => {
      const progress = parseAria2Progress(line);
      if (progress) options.onProgress?.(progress);
    },
  });
  if (result.aborted) return { aborted: true };
  if (result.code !== 0) throw errorForExitCode(result.code);
  return { aborted: false };
}
