import { RECENT_DIRS_MAX, type DownloadCategory } from '@app/shared';
import { mkdir, stat } from 'node:fs/promises';
import { AppError } from '../errors';
import type { SettingsService } from '../settings';

/** Crée le dossier de destination si besoin ; message clair s'il n'est pas utilisable. */
export async function ensureDirectory(dir: string): Promise<string> {
  try {
    await mkdir(dir, { recursive: true });
    if (!(await stat(dir)).isDirectory()) throw new Error('pas un dossier');
    return dir;
  } catch {
    throw new AppError('PERMISSION', 'Ce dossier n’est pas accessible. Choisissez-en un autre.');
  }
}

/**
 * Historique des 5 derniers dossiers et dossier mémorisé par catégorie (§7.1), communs aux
 * modules Téléchargements et Médias.
 */
export function rememberDirectory(
  settings: SettingsService,
  dir: string,
  categories: readonly DownloadCategory[],
): void {
  const current = settings.get();
  const recentDirs = [dir, ...current.recentDirs.filter((entry) => entry !== dir)].slice(
    0,
    RECENT_DIRS_MAX,
  );
  const categoryDirs = { ...current.categoryDirs };
  for (const category of categories) {
    if (category !== 'other') categoryDirs[category] = dir;
  }
  settings.set({ recentDirs, categoryDirs });
}
