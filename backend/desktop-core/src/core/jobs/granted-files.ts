import { CONVERTER_BATCH_MAX } from '@app/shared';
import { stat } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { AppError } from '../errors';

const key = (path: string) => {
  const absolute = resolve(path);
  return process.platform === 'win32' ? absolute.toLowerCase() : absolute;
};

/**
 * Fichiers que l'utilisateur a lui-même désignés pendant la session (dépôt ou sélecteur du
 * système). Les modules qui lisent des fichiers locaux n'acceptent que ceux-là : une interface
 * compromise ne peut pas faire lire n'importe quel fichier du disque.
 */
export class GrantedFiles {
  private readonly paths = new Set<string>();

  grant(paths: readonly string[]): void {
    for (const path of paths) this.paths.add(key(path));
  }

  has(path: string): boolean {
    return isAbsolute(path) && this.paths.has(key(path));
  }

  /** Refuse tout fichier que l'utilisateur n'a pas désigné (erreur `PERMISSION`). */
  assert(paths: readonly string[]): void {
    if (paths.some((path) => !this.has(path))) {
      throw new AppError(
        'PERMISSION',
        'Ajoutez ces fichiers en les déposant ou avec « Choisir des fichiers ».',
      );
    }
  }

  /**
   * Chemins déposés (lus par le preload) → fichiers existants seulement, dans l'ordre, sans
   * doublon, accordés.
   */
  async grantDropped(paths: readonly string[]): Promise<string[]> {
    const files: string[] = [];
    const seen = new Set<string>();
    for (const path of paths.slice(0, CONVERTER_BATCH_MAX)) {
      if (!path || !isAbsolute(path) || seen.has(key(path))) continue;
      seen.add(key(path));
      try {
        if ((await stat(path)).isFile()) files.push(resolve(path));
      } catch {
        // Fichier disparu entre le dépôt et la vérification : ignoré.
      }
    }
    this.grant(files);
    return files;
  }
}
