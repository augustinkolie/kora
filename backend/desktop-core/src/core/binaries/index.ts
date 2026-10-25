import { brand, type BinaryName, type BinaryState } from '@app/shared';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import embeddedManifest from '../../../resources/binaries/manifest.json';
import type { Logger } from '../logger';
import { BinaryManager } from './manager';
import { fetchNewerManifest, loadLocalManifest } from './manifest';
import { currentTarget } from './platform';

export interface StartBinariesOptions {
  binDir: string;
  isPackaged: boolean;
  /** `process.resourcesPath` de l'application empaquetée. */
  resourcesPath: string;
  logger: Logger;
  onState: (name: BinaryName, state: BinaryState) => void;
}

/** aria2c embarqué : `resources/bin/` une fois empaqueté, `resources/bin/<cible>/` en développement. */
function bundledDir({ isPackaged, resourcesPath }: StartBinariesOptions): string {
  if (isPackaged) return join(resourcesPath, 'bin');
  return join(__dirname, '..', 'resources', 'bin', `${process.platform}-${process.arch}`);
}

/**
 * Manifeste de remplacement pour les tests de bout en bout (serveur local), jamais lu
 * par l'application empaquetée.
 */
async function testManifest(options: StartBinariesOptions): Promise<unknown> {
  const file = process.env.APP_BINARIES_MANIFEST;
  if (!file || options.isPackaged) return undefined;
  options.logger.warn('Manifeste de test utilisé', { file });
  return JSON.parse(await readFile(file, 'utf8')) as unknown;
}

/** Une URL en `.invalid` (domaine réservé, jamais résolu) n'est pas consultée. */
function remoteManifestUrl(): string | undefined {
  const url = new URL(brand.urls.binariesManifest);
  return url.hostname.endsWith('.invalid') ? undefined : url.href;
}

/**
 * Démarre le BinaryManager à partir du manifeste local (immédiat), puis consulte le manifeste
 * distant en arrière-plan sans jamais retarder l'interface.
 */
export async function startBinaryManager(options: StartBinariesOptions): Promise<BinaryManager> {
  const { logger, binDir } = options;
  const cacheFile = join(binDir, 'manifest.json');
  const override = await testManifest(options);
  const manifest = await loadLocalManifest(override ?? embeddedManifest, cacheFile);

  const manager = new BinaryManager({
    binDir,
    manifest,
    target: currentTarget(),
    bundledDir: bundledDir(options),
    onState: options.onState,
    logger,
    ...(override ? { retryWait: 1 } : {}),
  });
  await manager.init();
  logger.info(`Binaires : manifeste révision ${manifest.revision}`, manager.status());

  const url = override ? undefined : remoteManifestUrl();
  if (url) {
    fetchNewerManifest({ url, cacheFile, current: manifest })
      .then((newer) => {
        if (!newer)
          logger.info(`Manifeste distant consulté : révision ${manifest.revision} à jour`);
        else if (manager.setManifest(newer)) {
          logger.info(`Manifeste distant révision ${newer.revision} appliqué`);
        }
      })
      .catch((error: unknown) => {
        logger.info('Manifeste distant indisponible, copie locale utilisée', {
          reason: error instanceof Error ? error.message : String(error),
        });
      });
  }
  return manager;
}
