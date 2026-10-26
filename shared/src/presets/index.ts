/**
 * Préréglages de conversion (§7.3), sans dépendance : importables par le frontend sans embarquer
 * zod. Le backend en déduit les arguments de FFmpeg ; l'interface, les choix et la taille estimée.
 */

export const conversionFormats = [
  'mp4',
  'mkv',
  'webm',
  'mp3',
  'm4a',
  'wav',
  'ogg',
  'flac',
] as const;
export type ConversionFormat = (typeof conversionFormats)[number];

export const conversionQualities = ['high', 'medium', 'light'] as const;
export type ConversionQuality = (typeof conversionQualities)[number];

export type FormatKind = 'video' | 'audio';

export interface FormatPreset {
  kind: FormatKind;
  /** Extension du fichier produit. */
  ext: string;
  /** Format sans perte (WAV, FLAC) : la qualité ne s'applique pas. */
  lossless: boolean;
}

export const formatPresets: Record<ConversionFormat, FormatPreset> = {
  mp4: { kind: 'video', ext: 'mp4', lossless: false },
  mkv: { kind: 'video', ext: 'mkv', lossless: false },
  webm: { kind: 'video', ext: 'webm', lossless: false },
  mp3: { kind: 'audio', ext: 'mp3', lossless: false },
  m4a: { kind: 'audio', ext: 'm4a', lossless: false },
  wav: { kind: 'audio', ext: 'wav', lossless: true },
  ogg: { kind: 'audio', ext: 'ogg', lossless: false },
  flac: { kind: 'audio', ext: 'flac', lossless: true },
};

export const videoConversionFormats = conversionFormats.filter(
  (f) => formatPresets[f].kind === 'video',
);
export const audioConversionFormats = conversionFormats.filter(
  (f) => formatPresets[f].kind === 'audio',
);

/** Définition maximale par qualité (`null` = celle d'origine). « Légère » : WhatsApp, data mobile. */
export const maxHeights: Record<ConversionQuality, number | null> = {
  high: null,
  medium: 720,
  light: 480,
};

/** Débit vidéo H.264 (kbit/s) selon la qualité et la hauteur produite. */
export function videoKbps(quality: ConversionQuality, height: number): number {
  const steps: Record<ConversionQuality, [number, number][]> = {
    high: [
      [2160, 16000],
      [1440, 10000],
      [1080, 6000],
      [720, 3000],
      [480, 1500],
      [0, 900],
    ],
    medium: [
      [720, 1800],
      [480, 1000],
      [0, 600],
    ],
    light: [
      [480, 700],
      [360, 450],
      [0, 300],
    ],
  };
  return (steps[quality].find(([min]) => height >= min) ?? [0, 300])[1];
}

/** VP9 atteint la même qualité qu'H.264 avec environ 30 % de débit en moins. */
export const VP9_FACTOR = 0.7;

/** Débit audio (kbit/s) par format et qualité ; `null` pour les formats sans perte. */
export function audioKbps(format: ConversionFormat, quality: ConversionQuality): number | null {
  if (formatPresets[format].lossless) return null;
  const table: Record<ConversionQuality, number> =
    format === 'mp3'
      ? { high: 320, medium: 192, light: 96 }
      : format === 'webm'
        ? { high: 160, medium: 112, light: 64 }
        : { high: 256, medium: 160, light: 96 };
  return table[quality];
}

/** Hauteur produite : celle d'origine, plafonnée par la qualité, toujours paire. */
export function outputHeight(sourceHeight: number, quality: ConversionQuality): number {
  const max = maxHeights[quality];
  const height = max === null ? sourceHeight : Math.min(sourceHeight, max);
  return Math.max(2, Math.floor(height / 2) * 2);
}

export interface SourceInfo {
  duration: number | null;
  /** Hauteur de la vidéo, `null` sans vidéo. */
  height: number | null;
  hasAudio: boolean;
  /** Canaux audio de la source (WAV / FLAC). */
  channels?: number | null;
  sampleRate?: number | null;
}

/**
 * Taille estimée du fichier produit (octets), `null` si la durée est inconnue. WAV : PCM 16 bits ;
 * FLAC : ~60 % du WAV.
 */
export function estimateSize(
  source: SourceInfo,
  format: ConversionFormat,
  quality: ConversionQuality,
): number | null {
  if (!source.duration) return null;
  const preset = formatPresets[format];
  let kbps = 0;
  if (preset.kind === 'video' && source.height) {
    const video = videoKbps(quality, outputHeight(source.height, quality));
    kbps += format === 'webm' ? video * VP9_FACTOR : video;
  }
  if (source.hasAudio) {
    if (preset.lossless) {
      const pcm = ((source.sampleRate ?? 44100) * 16 * (source.channels ?? 2)) / 1000;
      kbps += format === 'flac' ? pcm * 0.6 : pcm;
    } else {
      kbps += audioKbps(format, quality) ?? 0;
    }
  }
  return Math.round(((kbps * 1000) / 8) * source.duration);
}
