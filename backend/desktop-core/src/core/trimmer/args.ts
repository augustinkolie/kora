import {
  audioConversionFormats,
  formatTimecode,
  type ConversionFormat,
  type MediaProbe,
  type TrimMode,
} from '@app/shared';
import { basename, extname } from 'node:path';

/** Conteneurs connus → format de sortie de FFmpeg pour une copie sans réencodage. */
const COPY_MUXERS: Record<string, string> = {
  mp4: 'mp4',
  m4v: 'mp4',
  mov: 'mov',
  mkv: 'matroska',
  webm: 'webm',
  avi: 'avi',
  ts: 'mpegts',
  '3gp': '3gp',
  flv: 'flv',
  wmv: 'asf',
  mpg: 'mpeg',
  mpeg: 'mpeg',
  ogv: 'ogg',
  mp3: 'mp3',
  m4a: 'ipod',
  aac: 'adts',
  wav: 'wav',
  flac: 'flac',
  ogg: 'ogg',
  oga: 'ogg',
  opus: 'opus',
  wma: 'asf',
  amr: 'amr',
};

/**
 * Format du fichier produit. Rapide : le conteneur d'origine (MKV s'il est inconnu). Précis : MP4
 * pour une vidéo, le format audio d'origine s'il fait partie des préréglages, sinon MP3.
 */
export function trimOutput(
  source: string,
  probe: MediaProbe,
  mode: TrimMode,
): { ext: string; muxer?: string; format?: ConversionFormat } {
  const ext = extname(source).slice(1).toLowerCase();
  if (mode === 'fast') {
    const muxer = COPY_MUXERS[ext];
    return muxer ? { ext, muxer } : { ext: 'mkv', muxer: 'matroska' };
  }
  if (probe.video) return { ext: 'mp4', format: 'mp4' };
  const audio = audioConversionFormats.find((format) => format === ext);
  return audio ? { ext: audio, format: audio } : { ext: 'mp3', format: 'mp3' };
}

/** Nom du fichier produit : « nom (extrait 1h02m03s) » d'après le début de l'extrait. */
export function trimBaseName(source: string, start: number): string {
  const [whole = '0'] = formatTimecode(start).split('.');
  const parts = whole.split(':').map(Number);
  const [hours, minutes, seconds] = parts.length === 3 ? parts : [0, parts[0] ?? 0, parts[1] ?? 0];
  const pad = (value = 0) => String(value).padStart(2, '0');
  const label = hours
    ? `${hours}h${pad(minutes)}m${pad(seconds)}s`
    : `${pad(minutes)}m${pad(seconds)}s`;
  return `${basename(source, extname(source))} (extrait ${label})`;
}

/**
 * Export rapide (§7.4) : copie des flux sans réencodage, instantanée ; la coupe commence sur
 * l'image clé qui précède le début demandé.
 */
export function fastTrimArgs(options: {
  source: string;
  output: string;
  start: number;
  end: number;
  muxer: string;
}): string[] {
  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-ss',
    options.start.toFixed(3),
    '-to',
    options.end.toFixed(3),
    '-i',
    options.source,
    '-map',
    '0:v?',
    '-map',
    '0:a?',
    '-map_metadata',
    '0',
    '-c',
    'copy',
    '-avoid_negative_ts',
    'make_zero',
    ...(options.muxer === 'mp4' || options.muxer === 'mov' || options.muxer === 'ipod'
      ? ['-movflags', '+faststart']
      : []),
    '-progress',
    'pipe:1',
    '-nostats',
    '-f',
    options.muxer,
    options.output,
  ];
}
