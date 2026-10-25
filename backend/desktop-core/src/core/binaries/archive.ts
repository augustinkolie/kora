import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, lstat, mkdir, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import type { BinaryArtifact } from '@app/shared';
import { runProcess } from '../process';

/** Empreinte SHA-256 d'un fichier, lue en flux (aucun chargement complet en mémoire). */
export function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });
}

export class ExtractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExtractError';
  }
}

/**
 * `tar` du système : sous Windows 10+, `System32\tar.exe` (bsdtar) lit zip, tar.xz et tar.gz.
 * Le chemin complet évite un autre `tar` du PATH (celui de Git ne lit pas les zip).
 */
export function systemTar(platform: string = process.platform): string {
  if (platform === 'win32')
    return join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  return 'tar';
}

/** Vérifie qu'aucun fichier extrait (lien compris) ne sort du dossier d'extraction. */
async function assertContained(root: string): Promise<void> {
  const rootReal = await realpath(root);
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const target = await realpath(full).catch(() => full);
      const rel = relative(rootReal, target);
      if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
        throw new ExtractError(`Archive refusée : ${entry.name} sort du dossier d'installation.`);
      }
      if ((await lstat(full)).isDirectory()) await walk(full);
    }
  };
  await walk(root);
}

/**
 * Extrait l'archive dans `destDir` (créé s'il n'existe pas). Pour `archive: 'none'`,
 * le fichier téléchargé est l'exécutable lui-même : il est copié sous `executableName`.
 */
export async function extractArchive(
  archivePath: string,
  archive: BinaryArtifact['archive'],
  destDir: string,
  executableName: string,
): Promise<void> {
  await mkdir(destDir, { recursive: true });
  if (archive === 'none') {
    await copyFile(archivePath, join(destDir, executableName));
    return;
  }
  // bsdtar et GNU tar détectent seuls le format (zip, xz, gzip) et refusent les chemins absolus.
  const result = await runProcess(systemTar(), ['-x', '-f', archivePath, '-C', destDir]);
  if (result.code !== 0)
    throw new ExtractError(`Extraction impossible (tar, code ${result.code}).`);
  await assertContained(destDir);
}

/** Cherche un fichier par son nom dans l'arborescence extraite (insensible à la casse sous Windows). */
export async function findFile(root: string, fileName: string): Promise<string | undefined> {
  const wanted = process.platform === 'win32' ? fileName.toLowerCase() : fileName;
  const walk = async (dir: string): Promise<string | undefined> => {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const name = process.platform === 'win32' ? entry.name.toLowerCase() : entry.name;
      if (entry.isFile() && name === wanted) return join(dir, entry.name);
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const found = await walk(join(dir, entry.name));
        if (found) return found;
      }
    }
    return undefined;
  };
  return walk(root);
}
