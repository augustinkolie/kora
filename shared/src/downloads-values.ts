/**
 * Module Téléchargements (§7.1) : catégories et noms de fichiers, sans dépendance —
 * importable par le frontend sans embarquer zod. Les schémas sont dans downloads.ts.
 */
export const downloadCategories = [
  'video',
  'audio',
  'document',
  'archive',
  'program',
  'other',
] as const;
export type DownloadCategory = (typeof downloadCategories)[number];

const EXTENSIONS: Record<Exclude<DownloadCategory, 'other'>, readonly string[]> = {
  video: ['mp4', 'mkv', 'webm', 'avi', 'mov', 'wmv', 'flv', 'm4v', '3gp', 'mpg', 'mpeg', 'ts'],
  audio: ['mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'flac', 'wma', 'amr'],
  document: [
    'pdf',
    'doc',
    'docx',
    'xls',
    'xlsx',
    'ppt',
    'pptx',
    'odt',
    'ods',
    'odp',
    'txt',
    'rtf',
    'epub',
    'csv',
  ],
  archive: ['zip', 'rar', '7z', 'tar', 'gz', 'xz', 'bz2', 'tgz', 'iso'],
  program: ['exe', 'msi', 'apk', 'deb', 'rpm', 'appimage', 'dmg', 'bat', 'sh'],
};

const CATEGORY_BY_EXTENSION = new Map<string, DownloadCategory>(
  Object.entries(EXTENSIONS).flatMap(([category, extensions]) =>
    extensions.map((extension) => [extension, category as DownloadCategory] as const),
  ),
);

/** Catégorie déduite de l'extension (§7.1) ; `other` si inconnue ou absente. */
export function categoryOf(fileName: string): DownloadCategory {
  const match = /\.([a-z0-9]{1,10})$/i.exec(fileName.trim());
  const extension = match?.[1]?.toLowerCase();
  return (extension && CATEGORY_BY_EXTENSION.get(extension)) || 'other';
}

/** Nom de fichier tiré de l'URL (dernier segment du chemin), ou `undefined`. */
export function fileNameFromUrl(url: string): string | undefined {
  try {
    const { pathname } = new URL(url);
    const last = pathname.split('/').filter(Boolean).at(-1);
    if (!last) return undefined;
    const decoded = decodeURIComponent(last);
    return isValidFileName(decoded) ? decoded : undefined;
  } catch {
    return undefined;
  }
}

// Caractères interdits par Windows (et séparateurs de chemin), noms réservés.
const FORBIDDEN = /[<>:"/\\|?*]/;
/** Caractères de contrôle (U+0000 à U+001F), refusés eux aussi. */
const hasControlCharacter = (name: string) => [...name].some((char) => char.charCodeAt(0) < 0x20);
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/** Nom de fichier simple, valable sous Windows et Linux, sans chemin. */
export function isValidFileName(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= 240 &&
    name !== '.' &&
    name !== '..' &&
    !FORBIDDEN.test(name) &&
    !hasControlCharacter(name) &&
    !RESERVED.test(name) &&
    !/[. ]$/.test(name)
  );
}

/** Chemin absolu Windows (`C:\…`, `C:/…`) ou Linux (`/…`). */
export function isAbsolutePath(value: string): boolean {
  return /^(?:[a-zA-Z]:[\\/]|\/)/.test(value);
}

/** Limites de vitesse proposées (octets par seconde, 0 = illimitée). */
export const speedLimitOptions = [
  0,
  128 * 1024,
  256 * 1024,
  512 * 1024,
  1024 ** 2,
  2 * 1024 ** 2,
  5 * 1024 ** 2,
] as const;

/** Nombre de segments proposés par téléchargement (§7.1) ; au-delà de 8 : PRO (§10.1). */
export const segmentOptions = [1, 2, 4, 8, 16, 32] as const;

/** Historique des dossiers : les 5 derniers (§7.1). */
export const RECENT_DIRS_MAX = 5;
