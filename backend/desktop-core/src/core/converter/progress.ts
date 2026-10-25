import type { JobProgress } from '@app/shared';

/**
 * Progression de FFmpeg (`-progress pipe:1`) : blocs `clé=valeur` terminés par `progress=…`.
 * Le pourcentage est le temps produit ramené à la durée lue par `ffprobe` (§7.3).
 */
export class FfmpegProgressParser {
  private outTime = 0;
  private size = 0;
  private speed = 0;

  constructor(private readonly duration: number | null) {}

  parse(line: string): JobProgress | undefined {
    const separator = line.indexOf('=');
    if (separator < 0) return undefined;
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    switch (key) {
      case 'out_time_us': {
        const micros = Number(value);
        if (Number.isFinite(micros) && micros >= 0) this.outTime = micros / 1e6;
        return undefined;
      }
      case 'total_size': {
        const size = Number(value);
        if (Number.isFinite(size) && size >= 0) this.size = size;
        return undefined;
      }
      case 'speed': {
        const speed = Number.parseFloat(value);
        this.speed = Number.isFinite(speed) ? speed : 0;
        return undefined;
      }
      case 'progress':
        return this.progress(value === 'end');
      default:
        return undefined;
    }
  }

  private progress(end: boolean): JobProgress {
    const duration = this.duration ?? 0;
    // Juste avant la fin, la dernière étape (écriture de l'index) reste à faire : 99 % au plus.
    const ratio = end ? 1 : duration > 0 ? Math.min(0.99, this.outTime / duration) : 0;
    const remaining = duration - this.outTime;
    return {
      ratio,
      bytesDone: this.size,
      ...(end ? { bytesTotal: this.size } : {}),
      ...(!end && duration > 0 && this.speed > 0 && remaining > 0
        ? { eta: Math.round(remaining / this.speed) }
        : {}),
    };
  }
}
