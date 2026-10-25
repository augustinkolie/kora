/**
 * Valeurs du module Médias (§7.2), sans dépendance : importables par le frontend sans embarquer
 * zod. Les schémas sont dans media.ts.
 */

/**
 * Navigateurs dont la session peut être prêtée à yt-dlp (`--cookies-from-browser`) pour les
 * sites qui l'exigent (vérification « robot » de YouTube, vidéos réservées).
 */
export const cookieBrowsers = [
  'firefox',
  'edge',
  'chrome',
  'brave',
  'opera',
  'vivaldi',
  'chromium',
] as const;
export type CookieBrowser = (typeof cookieBrowsers)[number];

/** Nom propre de chaque navigateur (non traduit). */
export const cookieBrowserNames: Record<CookieBrowser, string> = {
  firefox: 'Firefox',
  edge: 'Microsoft Edge',
  chrome: 'Google Chrome',
  brave: 'Brave',
  opera: 'Opera',
  vivaldi: 'Vivaldi',
  chromium: 'Chromium',
};

/** Formats de l'option « Audio seulement ». */
export const audioFormats = ['mp3', 'm4a'] as const;
export type AudioFormat = (typeof audioFormats)[number];

/** Hauteurs proposées pour une playlist (les tailles réelles ne sont connues qu'à l'analyse d'une vidéo). */
export const playlistHeights = [1080, 720, 480, 360] as const;

/** Éléments d'une playlist listés au plus. */
export const MEDIA_PLAYLIST_MAX = 1000;

/** Débit visé pour le MP3 (kbit/s) : bonne qualité, taille raisonnable sur data mobile. */
export const MP3_BITRATE_KBPS = 192;

/** Qualité demandée : vidéo jusqu'à une hauteur (`null` = la meilleure), ou audio seul. */
export type MediaChoice =
  { kind: 'video'; height: number | null } | { kind: 'audio'; format: AudioFormat };

/** Libellé court d'une hauteur : 720 → « 720p », 2160 → « 4K ». */
export function heightLabel(height: number): string {
  if (height >= 2160) return '4K';
  if (height >= 1440) return '1440p';
  return `${height}p`;
}

/**
 * Lien collé → lien analysable : espaces retirés, `http(s)` uniquement.
 * Renvoie `undefined` pour tout autre texte.
 */
export function parseMediaUrl(text: string): string | undefined {
  const value = text.trim();
  if (!value || /\s/.test(value)) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}
