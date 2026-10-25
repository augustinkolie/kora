import type { JobProgress } from '@app/shared';
import { parseAria2Progress } from '../binaries/aria2-cli';
import { PROGRESS_PREFIX } from './args';

/** Part de la barre réservée aux téléchargements ; le reste couvre la fusion et la conversion. */
const DOWNLOAD_SHARE = 0.95;

// Motifs non ancrés : la dernière ligne de résumé d'aria2 ne se termine pas par un retour à la
// ligne, la ligne suivante de yt-dlp s'y colle (« [#c8d6cf 5.5MiB/6.0MiB(92%) …][kora] {…} »).
const POSTPROCESSORS =
  /\[(Merger|ExtractAudio|FixupM4a|FixupM3u8|FixupStretched|VideoRemuxer|VideoConvertor|FFmpeg\w*)\]/;

interface FileProgress {
  done: number;
  total: number;
  speed: number;
  eta?: number;
}

/** Ligne JSON de `--progress-template "download:[kora] %(progress)j"` (téléchargeur interne). */
interface YtProgress {
  status?: string;
  downloaded_bytes?: number | null;
  total_bytes?: number | null;
  total_bytes_estimate?: number | null;
  speed?: number | null;
  eta?: number | null;
}

function fromJson(text: string): FileProgress | undefined {
  let value: YtProgress;
  try {
    value = JSON.parse(text) as YtProgress;
  } catch {
    return undefined;
  }
  const total = value.total_bytes ?? value.total_bytes_estimate ?? 0;
  const done = value.downloaded_bytes ?? 0;
  if (value.status === 'finished') {
    const size = Math.max(total, done);
    return { done: size, total: size, speed: 0 };
  }
  if (value.status !== 'downloading' || total <= 0) return undefined;
  return {
    done: Math.min(done, total),
    total,
    speed: Math.max(0, value.speed ?? 0),
    ...(typeof value.eta === 'number' && value.eta >= 0 ? { eta: Math.round(value.eta) } : {}),
  };
}

/**
 * Progression d'une tâche Médias à partir de la sortie de yt-dlp, ligne par ligne : résumés
 * d'aria2 (flux HTTP), lignes JSON de yt-dlp (fragments DASH / HLS), puis étapes FFmpeg.
 * Une vidéo séparée de son audio compte deux fichiers : la barre avance sur l'ensemble.
 */
export class MediaProgressParser {
  /** Fichiers à télécharger (`format(s): 137+140` → 2). */
  private parts = 1;
  private index = -1;
  private finishedBytes = 0;
  private current: FileProgress | undefined;
  /** Fichiers en cours d'écriture, à mettre à la corbeille si la tâche est supprimée. */
  readonly destinations: string[] = [];

  constructor(private readonly onDestination?: (paths: readonly string[]) => void) {}

  parse(line: string): JobProgress | undefined {
    const json = line.indexOf(PROGRESS_PREFIX);
    if (json >= 0) return this.update(fromJson(line.slice(json + PROGRESS_PREFIX.length).trim()));
    const formats = /\[info\] .+: Downloading \d+ format\(s\): (\S+)/.exec(line);
    if (formats) {
      this.parts = (formats[1] ?? '').split('+').length;
      return undefined;
    }
    const destination = /\[download\] Destination: (.+)$/.exec(line);
    if (destination) {
      this.nextFile();
      this.destinations.push(destination[1] ?? '');
      this.onDestination?.(this.destinations);
      return this.progress();
    }
    if (/\[download\] .+ has already been downloaded$/.test(line)) {
      this.nextFile();
      this.current = { done: 0, total: 0, speed: 0 };
      return this.progress(1);
    }
    if (POSTPROCESSORS.test(line)) {
      if (this.current) {
        this.current = { ...this.current, done: this.current.total, speed: 0 };
      }
      return { ratio: DOWNLOAD_SHARE, ...this.bytes(true) };
    }
    return this.update(this.fromAria2(line));
  }

  private update(file: FileProgress | undefined): JobProgress | undefined {
    if (!file) return undefined;
    if (this.index < 0) this.nextFile();
    this.current = file;
    return this.progress();
  }

  private fromAria2(line: string): FileProgress | undefined {
    const progress = parseAria2Progress(line);
    if (!progress) return undefined;
    return {
      done: progress.bytesDone,
      total: progress.bytesTotal,
      speed: progress.speed,
      ...(progress.eta !== undefined ? { eta: progress.eta } : {}),
    };
  }

  private nextFile(): void {
    if (this.current) this.finishedBytes += Math.max(this.current.total, this.current.done);
    this.current = undefined;
    this.index += 1;
    if (this.index >= this.parts) this.parts = this.index + 1;
  }

  private bytes(last: boolean): Pick<JobProgress, 'bytesDone' | 'bytesTotal'> {
    const done = this.finishedBytes + (this.current?.done ?? 0);
    const total = this.finishedBytes + (this.current?.total ?? 0);
    return {
      bytesDone: done,
      // Taille totale connue seulement quand le dernier fichier a commencé.
      ...(last && this.current && this.current.total > 0 ? { bytesTotal: total } : {}),
    };
  }

  private progress(fileRatio?: number): JobProgress {
    const current = this.current;
    const ratio =
      fileRatio ?? (current && current.total > 0 ? Math.min(1, current.done / current.total) : 0);
    const index = Math.max(0, this.index);
    const last = index >= this.parts - 1;
    return {
      ratio: Math.min(DOWNLOAD_SHARE, (DOWNLOAD_SHARE * (index + ratio)) / this.parts),
      ...this.bytes(last),
      ...(current?.speed ? { speed: current.speed } : {}),
      ...(last && current?.eta !== undefined ? { eta: current.eta } : {}),
    };
  }
}
