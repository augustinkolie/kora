import {
  audioKbps,
  formatPresets,
  maxHeights,
  outputHeight,
  videoKbps,
  VP9_FACTOR,
  type ConversionFormat,
  type ConversionQuality,
} from '@app/shared';

/** Format de sortie de FFmpeg (`-f`) : le fichier est écrit sous un nom temporaire `.part`. */
const MUXERS: Record<ConversionFormat, string> = {
  mp4: 'mp4',
  mkv: 'matroska',
  webm: 'webm',
  mp3: 'mp3',
  m4a: 'ipod',
  wav: 'wav',
  ogg: 'ogg',
  flac: 'flac',
};

export interface ConversionArgsOptions {
  source: string;
  /** Fichier temporaire écrit par FFmpeg. */
  output: string;
  format: ConversionFormat;
  quality: ConversionQuality;
  /** Hauteur de la vidéo source (`null` sans vidéo). */
  sourceHeight: number | null;
  /** Mode PC modeste (§8) : FFmpeg limité à 2 fils. */
  modest: boolean;
  /** Extrait seulement (Découpage précis) : début et durée en secondes. */
  range?: { start: number; duration: number };
}

function audioCodec(format: ConversionFormat, quality: ConversionQuality): string[] {
  const kbps = audioKbps(format, quality);
  const bitrate = kbps ? ['-b:a', `${kbps}k`] : [];
  switch (format) {
    case 'mp3':
      return ['-c:a', 'libmp3lame', ...bitrate];
    case 'webm':
      return ['-c:a', 'libopus', ...bitrate];
    case 'ogg':
      return ['-c:a', 'libvorbis', ...bitrate];
    case 'wav':
      return ['-c:a', 'pcm_s16le'];
    case 'flac':
      return ['-c:a', 'flac'];
    default:
      return ['-c:a', 'aac', ...bitrate, '-ac', '2'];
  }
}

function videoCodec(options: ConversionArgsOptions): string[] {
  const max = maxHeights[options.quality];
  // Hauteur plafonnée et paire, largeur proportionnelle (paire elle aussi).
  const scale = max === null ? [] : ['-vf', `scale=-2:trunc(min(ih\\,${max})/2)*2`];
  const height = outputHeight(options.sourceHeight ?? max ?? 720, options.quality);
  const kbps = videoKbps(options.quality, height);
  if (options.format === 'webm') {
    const target = Math.round(kbps * VP9_FACTOR);
    return [
      ...scale,
      '-c:v',
      'libvpx-vp9',
      '-b:v',
      `${target}k`,
      '-deadline',
      'good',
      '-cpu-used',
      '4',
      '-row-mt',
      '1',
      '-pix_fmt',
      'yuv420p',
    ];
  }
  return [
    ...scale,
    '-c:v',
    'libopenh264',
    '-rc_mode',
    'bitrate',
    '-b:v',
    `${kbps}k`,
    '-maxrate',
    `${Math.round(kbps * 1.5)}k`,
    '-pix_fmt',
    'yuv420p',
  ];
}

/**
 * Conversion d'un fichier (§7.3) : jamais de shell, chemin source après `-i`, progression lisible
 * sur la sortie standard (`-progress pipe:1 -nostats`), format de sortie explicite.
 */
export function conversionArgs(options: ConversionArgsOptions): string[] {
  const preset = formatPresets[options.format];
  const streams =
    preset.kind === 'video'
      ? [
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          ...videoCodec(options),
          ...audioCodec(options.format, options.quality),
        ]
      : ['-map', '0:a:0', '-vn', ...audioCodec(options.format, options.quality)];
  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    ...(options.modest ? ['-threads', '2'] : []),
    ...(options.range ? ['-ss', options.range.start.toFixed(3)] : []),
    '-i',
    options.source,
    ...(options.range ? ['-t', options.range.duration.toFixed(3)] : []),
    '-map_metadata',
    '0',
    ...streams,
    ...(options.format === 'mp4' || options.format === 'm4a' ? ['-movflags', '+faststart'] : []),
    '-progress',
    'pipe:1',
    '-nostats',
    '-f',
    MUXERS[options.format],
    options.output,
  ];
}
