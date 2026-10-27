import { CROCKFORD } from './license-values.ts';
import type { AudioFormat } from './media-values.ts';

/**
 * Pont entre l'extension navigateur et l'application (§12), sans dépendance : utilisé par le cœur
 * de l'application, son interface et l'extension.
 */

/** Port du serveur local de l'application (127.0.0.1 seulement). */
export const EXTENSION_PORT = 47823;

/** Version du protocole : préfixe des routes (`/v1/hello`, `/v1/send`). */
export const EXTENSION_API = '/v1';

/** Nature de ce que l'extension envoie : la page entière, un lien, une vidéo ou un son de la page. */
export const sendKinds = ['page', 'link', 'media'] as const;
export type SendKind = (typeof sendKinds)[number];

export interface SendRequest {
  url: string;
  kind: SendKind;
  title?: string;
  /** Referer que le navigateur aurait envoyé (page ou cadre d'où vient l'adresse). */
  referer?: string;
}

/** Module de l'application qui reçoit un lien. */
export type IncomingTarget = 'downloads' | 'media';

/**
 * Réponse de `POST /v1/analyze` (bouton sur les vidéos) : qualités d'une vidéo, fichier direct,
 * ou lien à ouvrir dans l'application (playlist, magnet).
 */
export type QuickOptions =
  | {
      kind: 'video';
      title: string;
      site: string;
      duration: number | null;
      /** De la meilleure à la moins bonne ; `height` nulle : une seule qualité, « la meilleure ». */
      video: { height: number | null; size: number | null; ext: string }[];
      audio: { format: AudioFormat; size: number | null }[];
    }
  | { kind: 'file'; name: string }
  | { kind: 'open'; title: string };

/** Choix envoyé par `POST /v1/download`. */
export type QuickChoice =
  | { kind: 'video'; height: number | null }
  | { kind: 'audio'; format: AudioFormat }
  | { kind: 'file' };

export interface DownloadRequest {
  url: string;
  title?: string;
  referer?: string;
  choice: QuickChoice;
}

const TOKEN_GROUPS = 5;
const GROUP_LENGTH = 4;

/** Code d'association lisible (`XXXX-XXXX-XXXX-XXXX-XXXX`, 100 bits) à partir de 13 octets. */
export function formatPairingCode(random: Uint8Array): string {
  if (random.length < 13) throw new Error('13 octets aléatoires attendus');
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of random.subarray(0, 13)) {
    value = ((value << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5 && out.length < TOKEN_GROUPS * GROUP_LENGTH) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return Array.from({ length: TOKEN_GROUPS }, (_, index) =>
    out.slice(index * GROUP_LENGTH, (index + 1) * GROUP_LENGTH),
  ).join('-');
}

/**
 * Code saisi par l'utilisateur ramené à sa forme canonique (majuscules, tirets, confusions
 * O/0 et I/L/1 corrigées) ; `null` s'il n'a pas le bon format.
 */
export function normalizePairingCode(input: string): string | null {
  const compact = input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (compact.length !== TOKEN_GROUPS * GROUP_LENGTH) return null;
  if ([...compact].some((char) => !CROCKFORD.includes(char))) return null;
  return compact.match(new RegExp(`.{${GROUP_LENGTH}}`, 'g'))?.join('-') ?? null;
}

/**
 * Fichiers téléchargés directement (module Téléchargements) : archives, programmes, images
 * disque, documents, vidéo et audio en fichier. Toute autre adresse est une page (module Médias).
 */
const FILE_EXTENSIONS = new Set([
  ...['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst'],
  ...['exe', 'msi', 'apk', 'deb', 'rpm', 'appimage', 'dmg', 'iso', 'img', 'bin'],
  ...['pdf', 'epub', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'csv'],
  ...['mp4', 'mkv', 'webm', 'avi', 'mov', 'wmv', 'flv', 'm4v', '3gp', 'ts'],
  ...['mp3', 'm4a', 'aac', 'ogg', 'opus', 'flac', 'wav', 'wma'],
  ...['jpg', 'jpeg', 'png', 'gif', 'webp', 'torrent'],
]);

/** Extension du dernier segment du chemin (`video.MP4` → `mp4`), sans la requête. */
export function fileExtension(url: string): string | null {
  try {
    const name = new URL(url).pathname.split('/').at(-1) ?? '';
    const match = /\.([a-z0-9]{1,9})$/i.exec(name);
    return match?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

/** Module qui reçoit un lien envoyé par l'extension (voir DECISIONS 2026-10-27). */
export function incomingTarget(url: string): IncomingTarget {
  if (url.startsWith('magnet:')) return 'downloads';
  const extension = fileExtension(url);
  return extension && FILE_EXTENSIONS.has(extension) ? 'downloads' : 'media';
}

/** Adresse acceptée par le pont : web, FTP ou magnet, 4 096 caractères au plus. */
export function isSendableUrl(url: string): boolean {
  if (url.length > 4096) return false;
  if (/^magnet:\?/i.test(url)) return true;
  try {
    return ['http:', 'https:', 'ftp:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}
