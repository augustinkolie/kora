import {
  binaryNames,
  type BinaryArtifact,
  type BinaryErrorCode,
  type BinaryManifest,
  type BinaryName,
  type BinaryState,
  type BinaryStates,
  type PlatformTarget,
} from '@app/shared';
import { existsSync } from 'node:fs';
import {
  chmod,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  statfs,
  writeFile,
} from 'node:fs/promises';
import { join, relative } from 'node:path';
import { AppError } from '../errors';
import type { Logger } from '../logger';
import { downloadWithAria2, DownloadError, type Aria2DownloadOptions } from './aria2-cli';
import { ExtractError, extractArchive, findFile, sha256File } from './archive';
import { executableFileName } from './platform';

/** Contenu de `bin/<nom>/installed.json`, écrit en dernier : sa présence vaut installation complète. */
interface InstalledRecord {
  version: string;
  sha256: string;
  /** Exécutable (sans extension) → chemin relatif au dossier de la version. */
  files: Record<string, string>;
  installedAt: number;
}

export interface BinaryManagerOptions {
  /** `userData/bin` : `bin/<nom>/<version>/`, téléchargements dans `bin/.downloads/`. */
  binDir: string;
  manifest: BinaryManifest;
  target: PlatformTarget | null;
  /** Dossier contenant l'aria2c embarqué dans l'application. */
  bundledDir: string;
  onState: (name: BinaryName, state: BinaryState) => void;
  logger?: Logger;
  /** Injectables pour les tests. */
  download?: (options: Aria2DownloadOptions) => Promise<{ aborted: boolean }>;
  freeSpace?: (dir: string) => Promise<number>;
  /** Intervalle minimal entre deux envois de progression (§4.3). */
  progressIntervalMs?: number;
  retryWait?: number;
}

/** Marge pour l'extraction : une archive décompressée occupe jusqu'à ~3 fois sa taille. */
const EXTRACTION_FACTOR = 3;

const EXTENSIONS: Record<BinaryArtifact['archive'], string> = {
  zip: 'zip',
  'tar.xz': 'tar.xz',
  'tar.gz': 'tar.gz',
  none: 'bin',
};

async function defaultFreeSpace(dir: string): Promise<number> {
  const stats = await statfs(dir);
  return stats.bavail * stats.bsize;
}

function errorCodeOf(error: unknown): BinaryErrorCode {
  if (error instanceof DownloadError) return error.code;
  if (error instanceof ExtractError) return 'extract';
  if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOSPC') return 'disk-full';
  return 'unknown';
}

/**
 * Installe à la demande les binaires externes (§5) : téléchargement par aria2 (reprise après
 * coupure), vérification SHA-256 obligatoire avant extraction, installation atomique dans
 * `bin/<nom>/<version>/`. Rien n'est installé sans un appel explicite à `install`.
 */
export class BinaryManager {
  private readonly installed = new Map<BinaryName, InstalledRecord>();
  private readonly states = new Map<BinaryName, BinaryState>();
  private readonly running = new Map<BinaryName, AbortController>();
  private readonly downloadsDir: string;
  private readonly download: NonNullable<BinaryManagerOptions['download']>;
  private readonly freeSpace: NonNullable<BinaryManagerOptions['freeSpace']>;
  private manifest: BinaryManifest;

  constructor(private readonly options: BinaryManagerOptions) {
    this.manifest = options.manifest;
    this.downloadsDir = join(options.binDir, '.downloads');
    this.download = options.download ?? downloadWithAria2;
    this.freeSpace = options.freeSpace ?? defaultFreeSpace;
  }

  /** Lit les installations existantes et nettoie les restes d'installations interrompues. */
  async init(): Promise<void> {
    await mkdir(this.downloadsDir, { recursive: true });
    const expected = new Set<string>();
    for (const name of binaryNames) {
      const record = await this.readRecord(name);
      if (record) this.installed.set(name, record);
      await this.removeStaging(name);
      const file = this.artifact(name) ? this.downloadFileName(name) : undefined;
      if (file) expected.add(file).add(`${file}.aria2`);
      this.states.set(name, this.baseState(name));
    }
    // Téléchargements partiels d'anciennes versions : plus jamais repris.
    for (const file of await readdir(this.downloadsDir)) {
      if (!expected.has(file))
        await rm(join(this.downloadsDir, file), { force: true, recursive: true });
    }
  }

  status(): BinaryStates {
    return Object.fromEntries(binaryNames.map((name) => [name, this.state(name)])) as BinaryStates;
  }

  state(name: BinaryName): BinaryState {
    return this.states.get(name) ?? this.baseState(name);
  }

  /** Chemin d'un exécutable installé ; `BINARY_MISSING` s'il n'est pas prêt. */
  executablePath(name: BinaryName, executable: string = name): string {
    const entry = this.manifest.binaries[name];
    if (entry.bundled) {
      const path = join(this.options.bundledDir, executableFileName(executable));
      if (existsSync(path)) return path;
    } else {
      const record = this.installed.get(name);
      const file = record?.files[executable];
      if (record && file) return join(this.versionDir(name, record.version), file);
    }
    throw new AppError('BINARY_MISSING', `${name} n'est pas installé.`);
  }

  /**
   * Démarre (ou reprend) l'installation ; la fin est signalée par les changements d'état.
   * Les refus immédiats (binaire embarqué, plateforme non prise en charge) lèvent une AppError.
   */
  install(name: BinaryName): Promise<void> {
    const entry = this.manifest.binaries[name];
    const artifact = this.artifact(name);
    if (!artifact) throw new AppError('NOT_FOUND', `${name} n'est pas disponible pour ce système.`);
    if (entry.bundled) throw new AppError('VALIDATION', `${name} est inclus dans l'application.`);
    if (this.running.has(name)) return Promise.resolve();
    const controller = new AbortController();
    this.running.set(name, controller);
    return this.runInstall(name, artifact, controller.signal).finally(() =>
      this.running.delete(name),
    );
  }

  /** Interrompt le téléchargement ; le fichier partiel est conservé pour une reprise ultérieure. */
  cancel(name: BinaryName): void {
    this.running.get(name)?.abort();
  }

  currentManifest(): BinaryManifest {
    return this.manifest;
  }

  /** Une installation (ou mise à jour) de ce binaire est en cours. */
  isInstalling(name: BinaryName): boolean {
    return this.running.has(name);
  }

  /**
   * Remplace le manifeste (version distante plus récente) et recalcule les états.
   * Ignoré pendant une installation : il sera pris en compte au prochain démarrage.
   */
  setManifest(manifest: BinaryManifest): boolean {
    if (this.running.size > 0) return false;
    this.manifest = manifest;
    for (const name of binaryNames) {
      const next = this.baseState(name);
      if (JSON.stringify(next) !== JSON.stringify(this.states.get(name))) this.setState(name, next);
    }
    return true;
  }

  dispose(): void {
    for (const controller of this.running.values()) controller.abort();
  }

  private async runInstall(
    name: BinaryName,
    artifact: BinaryArtifact,
    signal: AbortSignal,
  ): Promise<void> {
    const { logger } = this.options;
    const entry = this.manifest.binaries[name];
    const archivePath = join(this.downloadsDir, this.downloadFileName(name));
    try {
      const aria2Path = this.executablePath('aria2', 'aria2c');
      const partial = existsSync(archivePath) ? (await stat(archivePath)).size : 0;
      const needed = Math.max(0, artifact.size - partial) + artifact.size * EXTRACTION_FACTOR;
      const free = await this.freeSpace(this.options.binDir);
      if (free < needed) {
        this.setError(
          name,
          'disk-full',
          `Espace disque insuffisant : ${Math.ceil(needed / 1024 ** 2)} Mo nécessaires.`,
        );
        return;
      }

      logger?.info(`Téléchargement de ${name} ${entry.version}`, { size: artifact.size, partial });
      this.setState(name, {
        status: 'downloading',
        bytesDone: partial,
        bytesTotal: artifact.size,
        speed: 0,
      });
      let lastEmit = 0;
      const interval = this.options.progressIntervalMs ?? 500;
      const result = await this.download({
        aria2Path,
        urls: artifact.urls,
        dir: this.downloadsDir,
        fileName: this.downloadFileName(name),
        signal,
        ...(this.options.retryWait !== undefined ? { retryWait: this.options.retryWait } : {}),
        onProgress: (progress) => {
          const now = Date.now();
          if (now - lastEmit < interval) return;
          lastEmit = now;
          this.setState(name, { status: 'downloading', ...progress });
        },
      });
      if (result.aborted) {
        logger?.info(`Téléchargement de ${name} interrompu, reprise possible`);
        this.setState(name, this.baseState(name));
        return;
      }

      this.setState(name, { status: 'installing' });
      const sha256 = await sha256File(archivePath);
      if (sha256 !== artifact.sha256) {
        logger?.warn(`Empreinte SHA-256 invalide pour ${name}`, {
          expected: artifact.sha256,
          actual: sha256,
        });
        await rm(archivePath, { force: true });
        await rm(`${archivePath}.aria2`, { force: true });
        this.setError(
          name,
          'checksum',
          'Le fichier téléchargé est corrompu : il a été supprimé. Réessayez.',
        );
        return;
      }

      await this.installVerified(
        name,
        entry.version,
        entry.executables,
        artifact,
        archivePath,
        sha256,
      );
      logger?.info(`${name} ${entry.version} installé`);
      this.setState(name, this.baseState(name));
    } catch (error) {
      const code = errorCodeOf(error);
      logger?.error(`Installation de ${name} impossible`, error);
      this.setError(
        name,
        code,
        error instanceof DownloadError || error instanceof ExtractError || error instanceof AppError
          ? error.message
          : 'Une erreur inattendue est survenue. Consultez les journaux.',
      );
    }
  }

  /** Extraction dans un dossier temporaire puis renommage : jamais d'installation à moitié. */
  private async installVerified(
    name: BinaryName,
    version: string,
    executables: readonly string[],
    artifact: BinaryArtifact,
    archivePath: string,
    sha256: string,
  ): Promise<void> {
    const staging = `${this.versionDir(name, version)}.staging`;
    const finalDir = this.versionDir(name, version);
    await rm(staging, { recursive: true, force: true });
    await extractArchive(
      archivePath,
      artifact.archive,
      staging,
      executableFileName(executables[0] ?? name),
    );

    const files: Record<string, string> = {};
    for (const executable of executables) {
      const found = await findFile(staging, executableFileName(executable));
      if (!found)
        throw new ExtractError(`${executableFileName(executable)} introuvable dans l'archive.`);
      if (process.platform !== 'win32') await chmod(found, 0o755);
      files[executable] = relative(staging, found);
    }

    await rm(finalDir, { recursive: true, force: true });
    await rename(staging, finalDir);
    const record: InstalledRecord = { version, sha256, files, installedAt: Date.now() };
    const recordFile = this.recordFile(name);
    await writeFile(`${recordFile}.tmp`, JSON.stringify(record, null, 2));
    await rename(`${recordFile}.tmp`, recordFile);
    this.installed.set(name, record);

    // Anciennes versions et archive : plus utiles. Une ancienne version encore en cours
    // d'exécution (analyse yt-dlp) ne peut pas être effacée sous Windows : elle le sera à la
    // prochaine installation, sans faire échouer celle-ci.
    for (const dir of await readdir(join(this.options.binDir, name))) {
      if (dir !== version && dir !== 'installed.json') {
        await rm(join(this.options.binDir, name, dir), { recursive: true, force: true }).catch(
          (error: unknown) =>
            this.options.logger?.warn('Ancienne version non supprimée', { name, dir, error }),
        );
      }
    }
    await rm(archivePath, { force: true });
    await rm(`${archivePath}.aria2`, { force: true });
  }

  private baseState(name: BinaryName): BinaryState {
    const entry = this.manifest.binaries[name];
    const artifact = this.artifact(name);
    if (!artifact) return { status: 'unsupported' };
    if (entry.bundled) {
      return existsSync(
        join(this.options.bundledDir, executableFileName(entry.executables[0] ?? name)),
      )
        ? { status: 'ready', version: entry.version }
        : {
            status: 'error',
            code: 'missing',
            message: `${name} est absent de l'installation.`,
            size: 0,
          };
    }
    const record = this.installed.get(name);
    if (!record) return { status: 'absent', size: artifact.size };
    if (record.version !== entry.version) {
      return {
        status: 'update-available',
        version: record.version,
        latestVersion: entry.version,
        size: artifact.size,
      };
    }
    return { status: 'ready', version: record.version };
  }

  private setState(name: BinaryName, state: BinaryState): void {
    this.states.set(name, state);
    this.options.onState(name, state);
  }

  private setError(name: BinaryName, code: BinaryErrorCode, message: string): void {
    this.setState(name, { status: 'error', code, message, size: this.artifact(name)?.size ?? 0 });
  }

  private artifact(name: BinaryName): BinaryArtifact | undefined {
    const { target } = this.options;
    return target ? this.manifest.binaries[name].platforms[target] : undefined;
  }

  private downloadFileName(name: BinaryName): string {
    const artifact = this.artifact(name);
    const version = this.manifest.binaries[name].version;
    return `${name}-${version}-${this.options.target}.${EXTENSIONS[artifact?.archive ?? 'none']}`;
  }

  private versionDir(name: BinaryName, version: string): string {
    return join(this.options.binDir, name, version);
  }

  private recordFile(name: BinaryName): string {
    return join(this.options.binDir, name, 'installed.json');
  }

  private async readRecord(name: BinaryName): Promise<InstalledRecord | undefined> {
    try {
      const record = JSON.parse(await readFile(this.recordFile(name), 'utf8')) as InstalledRecord;
      const dir = this.versionDir(name, record.version);
      const complete = Object.values(record.files).every((file) => existsSync(join(dir, file)));
      return complete ? record : undefined;
    } catch {
      return undefined;
    }
  }

  private async removeStaging(name: BinaryName): Promise<void> {
    const dir = join(this.options.binDir, name);
    if (!existsSync(dir)) return;
    for (const entry of await readdir(dir)) {
      if (entry.endsWith('.staging') || entry.endsWith('.tmp')) {
        await rm(join(dir, entry), { recursive: true, force: true });
      }
    }
  }
}
