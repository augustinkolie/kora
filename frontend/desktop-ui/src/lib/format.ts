// Formats d'affichage (§9.6) : « 1,2 Mo/s », « 640 Mo », « 1 h 05 min ».
// Espace insécable entre la valeur et l'unité.
const NBSP = '\u00a0';

const FR_UNITS = ['o', 'Ko', 'Mo', 'Go', 'To'] as const;
const UNITS: Record<string, readonly string[]> = {
  fr: FR_UNITS,
  en: ['B', 'KB', 'MB', 'GB', 'TB'],
};

function unitsFor(locale: string): readonly string[] {
  return UNITS[locale.slice(0, 2)] ?? FR_UNITS;
}

/** Taille en base 1024, comme l'Explorateur Windows. Une décimale sous 10, aucune au-delà. */
export function formatBytes(bytes: number, locale = 'fr'): string {
  const units = unitsFor(locale);
  if (!Number.isFinite(bytes) || bytes < 0) return `—`;
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  const digits = index === 0 || value >= 10 ? 0 : 1;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  return `${number}${NBSP}${units[index]}`;
}

export function formatSpeed(bytesPerSecond: number, locale = 'fr'): string {
  return `${formatBytes(bytesPerSecond, locale)}/s`;
}

/** Durée lisible : « 45 s », « 3 min 20 s », « 1 h 05 min ». */
export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '—';
  const seconds = Math.round(totalSeconds);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours > 0) return `${hours}${NBSP}h${NBSP}${String(minutes).padStart(2, '0')}${NBSP}min`;
  if (minutes > 0) return `${minutes}${NBSP}min${NBSP}${String(rest).padStart(2, '0')}${NBSP}s`;
  return `${rest}${NBSP}s`;
}
