import type { DownloadCategory, Settings } from '@app/shared';
import { categoryOf, fileNameFromUrl } from '@app/shared/downloads-values';

/**
 * Dossier proposé (§7.1) : celui mémorisé pour la catégorie (déduite du nom du fichier, ou
 * donnée : vidéo, audio), sinon le dossier par défaut des réglages, sinon le dossier
 * Téléchargements du système.
 */
export function suggestedDir(
  settings: Settings,
  systemDefault: string,
  file?: string | { category: DownloadCategory },
): string {
  const category =
    typeof file === 'object' ? file.category : file ? categoryOf(file) : ('other' as const);
  return (
    (category !== 'other' ? settings.categoryDirs[category] : undefined) ??
    settings.downloadDir ??
    systemDefault
  );
}

const PROTOCOLS = new Set(['http:', 'https:', 'ftp:']);

/** Lignes saisies → liens valides et nombre de lignes invalides. */
export function parseLinks(text: string): { valid: string[]; invalid: number } {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const valid: string[] = [];
  let invalid = 0;
  for (const line of lines) {
    try {
      const url = new URL(line);
      if (PROTOCOLS.has(url.protocol)) valid.push(url.href);
      else invalid += 1;
    } catch {
      invalid += 1;
    }
  }
  return { valid: [...new Set(valid)], invalid };
}

export { fileNameFromUrl };
