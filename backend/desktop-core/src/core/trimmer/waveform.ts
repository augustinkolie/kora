import { spawn } from 'node:child_process';
import { killProcessTree } from '../process';

/** Fréquence d'échantillonnage de la forme d'onde : largement suffisante pour l'affichage. */
export const WAVEFORM_RATE = 8000;
/** Pics calculés sur toute la durée. */
export const WAVEFORM_BUCKETS = 2000;

/** Audio décodé en mono 8 kHz, entiers 16 bits sur la sortie standard. */
export function waveformArgs(path: string): string[] {
  return [
    '-hide_banner',
    '-nostdin',
    '-v',
    'error',
    '-i',
    path,
    '-map',
    '0:a:0',
    '-vn',
    '-ac',
    '1',
    '-ar',
    String(WAVEFORM_RATE),
    '-f',
    's16le',
    'pipe:1',
  ];
}

/**
 * Pics d'amplitude par blocs d'échantillons (16 bits, petit-boutiste), alimentés morceau par
 * morceau : la mémoire reste constante quelle que soit la durée.
 */
export class PeakAccumulator {
  private readonly peaks: number[] = [];
  private current = 0;
  private count = 0;
  private carry: Buffer | undefined;

  constructor(private readonly samplesPerPeak: number) {}

  push(chunk: Buffer): void {
    let data = chunk;
    if (this.carry) {
      data = Buffer.concat([this.carry, chunk]);
      this.carry = undefined;
    }
    const usable = data.length - (data.length % 2);
    for (let offset = 0; offset < usable; offset += 2) {
      const sample = Math.abs(data.readInt16LE(offset));
      if (sample > this.current) this.current = sample;
      this.count += 1;
      if (this.count === this.samplesPerPeak) this.flushPeak();
    }
    if (usable < data.length) this.carry = data.subarray(usable);
  }

  /**
   * Pics entre 0 et 1, ramenés à `buckets` valeurs au plus et normalisés sur le plus fort (un
   * enregistrement faible reste lisible).
   */
  finish(buckets: number): number[] {
    if (this.count > 0) this.flushPeak();
    let peaks = this.peaks;
    if (peaks.length > buckets) {
      const merged: number[] = [];
      for (let index = 0; index < buckets; index += 1) {
        const from = Math.floor((index * peaks.length) / buckets);
        const to = Math.floor(((index + 1) * peaks.length) / buckets);
        merged.push(Math.max(...peaks.slice(from, Math.max(to, from + 1))));
      }
      peaks = merged;
    }
    const max = Math.max(0, ...peaks);
    return peaks.map((peak) => (max > 0 ? Math.round((peak / max) * 1000) / 1000 : 0));
  }

  private flushPeak(): void {
    this.peaks.push(this.current);
    this.current = 0;
    this.count = 0;
  }
}

/** Calcule la forme d'onde d'un fichier avec FFmpeg (aucun shell, arrêt sur `signal`). */
export function computeWaveform(
  ffmpeg: string,
  path: string,
  duration: number | null,
  signal?: AbortSignal,
): Promise<number[]> {
  const total = (duration ?? 600) * WAVEFORM_RATE;
  const accumulator = new PeakAccumulator(Math.max(1, Math.ceil(total / WAVEFORM_BUCKETS)));
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, waveformArgs(path), {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const onAbort = () => killProcessTree(child);
    signal?.addEventListener('abort', onAbort, { once: true });
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => accumulator.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-2000);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort);
      if (signal?.aborted) reject(new Error('interrompu'));
      else if (code !== 0) reject(new Error(`ffmpeg ${code}: ${stderr.trim().split('\n').at(-1)}`));
      else resolve(accumulator.finish(WAVEFORM_BUCKETS));
    });
  });
}
