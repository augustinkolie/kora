import { execFile } from 'node:child_process';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { promisify } from 'node:util';
import type { Logger } from '../logger';

const execFileAsync = promisify(execFile);

interface Entry {
  pid: number;
  /** Nom de l'exécutable (`ffmpeg.exe`). */
  image: string;
  /** Heure de lancement (ms) : un PID réutilisé par un autre processus a démarré plus tard. */
  startedAt: number;
}

export interface ProcessInfo {
  image: string;
  /** Heure de démarrage du processus (ms depuis l'époque Unix). */
  startTime: number;
}

/** Écart toléré entre l'heure enregistrée au lancement et l'heure de démarrage du système. */
const START_TOLERANCE_MS = 3000;

/**
 * Nom et heure de démarrage de processus vivants (une seule requête au système).
 * Windows : PowerShell `Get-Process` ; Linux : `/proc/<pid>/stat` et l'heure de démarrage du système.
 */
export async function processInfos(pids: readonly number[]): Promise<Map<number, ProcessInfo>> {
  const infos = new Map<number, ProcessInfo>();
  if (pids.length === 0) return infos;
  if (process.platform === 'win32') {
    const script =
      `Get-Process -Id ${pids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { ` +
      `"$($_.Id)|$($_.ProcessName)|$([DateTimeOffset]::new($_.StartTime).ToUnixTimeMilliseconds())" }; ` +
      // Un PID introuvable rendrait le code de sortie non nul et ferait perdre les autres résultats.
      'exit 0';
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', script],
        { windowsHide: true, timeout: 15_000 },
      );
      for (const line of stdout.split(/\r?\n/)) {
        const [pid, name, start] = line.trim().split('|');
        if (pid && name && start) {
          infos.set(Number(pid), { image: `${name}.exe`, startTime: Number(start) });
        }
      }
    } catch {
      // PowerShell indisponible : aucun processus n'est identifié, donc aucun n'est arrêté.
    }
    return infos;
  }
  try {
    const bootTime = Number(/^btime (\d+)$/m.exec(readFileSync('/proc/stat', 'utf8'))?.[1]);
    for (const pid of pids) {
      try {
        const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
        // Champs après le nom entre parenthèses ; `starttime` est le 22e champ (tops d'horloge).
        const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
        const ticks = Number(fields[19]);
        const image = readFileSync(`/proc/${pid}/comm`, 'utf8').trim();
        infos.set(pid, { image, startTime: bootTime * 1000 + (ticks / 100) * 1000 });
      } catch {
        // Processus terminé.
      }
    }
  } catch {
    // /proc illisible : aucun processus identifié.
  }
  return infos;
}

/** Même processus : même exécutable et démarré au moment de son inscription au registre. */
export function isSameProcess(entry: Entry, info: ProcessInfo): boolean {
  const sameImage =
    process.platform === 'win32'
      ? entry.image.toLowerCase() === info.image.toLowerCase()
      : entry.image.slice(0, 15) === info.image; // /proc/<pid>/comm est tronqué à 15 caractères.
  return sameImage && Math.abs(info.startTime - entry.startedAt) <= START_TOLERANCE_MS;
}

/**
 * Registre des processus lancés par l'application, écrit sur disque. Après un arrêt brutal
 * (sous Windows, les enfants survivent au parent), les processus orphelins sont arrêtés au
 * démarrage suivant — uniquement s'ils sont formellement identifiés (nom et heure de
 * démarrage) : un PID réutilisé par un autre programme n'est jamais touché.
 */
export class ProcessRegistry {
  private readonly entries = new Map<number, Entry>();

  constructor(
    private readonly file: string,
    private readonly logger?: Logger,
  ) {}

  register(pid: number, command: string): void {
    this.entries.set(pid, { pid, image: basename(command), startedAt: Date.now() });
    this.persist();
  }

  unregister(pid: number): void {
    if (this.entries.delete(pid)) this.persist();
  }

  /**
   * Arrête les processus encore vivants d'une session précédente. La liste est lue
   * immédiatement (avant toute nouvelle inscription) ; l'identification est asynchrone et ne
   * retarde pas le démarrage. Renvoie le nombre de processus arrêtés.
   */
  async cleanupOrphans(): Promise<number> {
    let previous: Entry[] = [];
    try {
      previous = JSON.parse(readFileSync(this.file, 'utf8')) as Entry[];
    } catch {
      previous = [];
    }
    this.persist();
    if (previous.length === 0) return 0;

    const infos = await processInfos(previous.map((entry) => entry.pid));
    let killed = 0;
    for (const entry of previous) {
      const info = infos.get(entry.pid);
      if (!info || !isSameProcess(entry, info)) continue;
      try {
        process.kill(entry.pid, 'SIGKILL');
        killed += 1;
        this.logger?.warn('Processus orphelin arrêté', entry);
      } catch {
        // Déjà terminé entre-temps.
      }
    }
    return killed;
  }

  private persist(): void {
    try {
      writeFileSync(`${this.file}.tmp`, JSON.stringify([...this.entries.values()]));
      renameSync(`${this.file}.tmp`, this.file);
    } catch (error) {
      this.logger?.warn('Registre des processus non enregistré', error);
    }
  }
}
