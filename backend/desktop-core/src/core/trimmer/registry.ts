import { brand } from '@app/shared';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

/** Hôtes du protocole `<id>-media://` : un fichier entier, ou une miniature d'un dossier du cache. */
const MEDIA_HOST = 'media';
const THUMBS_HOST = 'thumbs';
const TOKEN = /^[0-9a-f]{32}$/;
const MAX_THUMBNAILS = 1000;

/** Nom d'une miniature dans son dossier du cache. */
export const thumbnailFile = (index: number) => `thumb-${index}.jpg`;

/**
 * Adresses de lecture opaques du protocole `<id>-media://` (§7.4) : l'interface ne reçoit que des
 * jetons aléatoires, chacun lié à un fichier accordé ou à un dossier de miniatures. Une adresse
 * forgée ne mène à rien : aucun chemin n'est jamais lu depuis l'adresse.
 */
export class MediaRegistry {
  private readonly files = new Map<string, string>();
  private readonly thumbDirs = new Map<string, string>();
  private readonly tokensByPath = new Map<string, string>();

  /** Adresse de lecture d'un fichier (même jeton pour le même fichier pendant la session). */
  fileUrl(path: string): string {
    return `${brand.mediaScheme}://${MEDIA_HOST}/${this.token(this.files, path)}`;
  }

  /** Adresse de la miniature `index` d'un dossier du cache. */
  thumbnailUrl(dir: string, index: number): string {
    return `${brand.mediaScheme}://${THUMBS_HOST}/${this.token(this.thumbDirs, dir)}/${index}`;
  }

  /** Adresse reçue → chemin à lire, ou `undefined` si l'adresse n'a pas été délivrée. */
  resolve(url: string): string | undefined {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return undefined;
    }
    if (parsed.protocol !== `${brand.mediaScheme}:` || parsed.search || parsed.username) {
      return undefined;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parsed.hostname === MEDIA_HOST && parts.length === 1) {
      const [token = ''] = parts;
      return TOKEN.test(token) ? this.files.get(token) : undefined;
    }
    if (parsed.hostname === THUMBS_HOST && parts.length === 2) {
      const [token = '', index = ''] = parts;
      const dir = TOKEN.test(token) ? this.thumbDirs.get(token) : undefined;
      const number = /^\d{1,4}$/.test(index) ? Number(index) : -1;
      return dir && number >= 0 && number < MAX_THUMBNAILS
        ? join(dir, thumbnailFile(number))
        : undefined;
    }
    return undefined;
  }

  private token(map: Map<string, string>, path: string): string {
    const key = `${map === this.files ? MEDIA_HOST : THUMBS_HOST}:${path}`;
    const known = this.tokensByPath.get(key);
    if (known) return known;
    const token = randomBytes(16).toString('hex');
    map.set(token, path);
    this.tokensByPath.set(key, token);
    return token;
  }
}
