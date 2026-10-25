import { brand, type BinaryName, type BinaryState } from '@app/shared';
import { readFile, rename, writeFile } from 'node:fs/promises';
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
  /** Après le démarrage, puis après chaque consultation du manifeste distant (mises à jour). */
  onChecked?: (manager: BinaryManager) => void;
}

/** Le manifeste distant est consulté au plus une fois par 24 h (§7.2 : mises à jour de yt-dlp). */
export const MANIFEST_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** L'échéance est réévaluée toutes les heures quand l'application reste ouverte. */
const RECHECK_TIMER_MS = 60 * 60 * 1000;

export function isCheckDue(lastCheckedAt: number | undefined, now: number): boolean {
  return (
    lastCheckedAt === undefined ||
    now - lastCheckedAt >= MANIFEST_CHECK_INTERVAL_MS ||
    now < lastCheckedAt
  );
}

async function readLastCheck(file: string): Promise<number | undefined> {
  try {
    const value = (JSON.parse(await readFile(file, 'utf8')) as { checkedAt?: unknown }).checkedAt;
    return typeof value === 'number' ? value : undefined;
  } catch {
    return undefined;
  }
}

async function writeLastCheck(file: string, checkedAt: number): Promise<void> {
  await writeFile(`${file}.tmp`, JSON.stringify({ checkedAt }));
  await rename(`${file}.tmp`, file);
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
 * distant en arrière-plan (au plus une fois par 24 h) sans jamais retarder l'interface.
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

  options.onChecked?.(manager);

  const url = override ? undefined : remoteManifestUrl();
  if (url) {
    const stampFile = join(binDir, 'manifest-checked.json');
    let checking = false;
    const check = async () => {
      if (checking || !isCheckDue(await readLastCheck(stampFile), Date.now())) return;
      checking = true;
      try {
        const current = manager.currentManifest();
        const newer = await fetchNewerManifest({ url, cacheFile, current });
        // Hors ligne : nouvel essai à la prochaine échéance horaire, l'horodatage n'est pas écrit.
        await writeLastCheck(stampFile, Date.now());
        if (!newer) logger.info(`Manifeste distant consulté : révision ${current.revision} à jour`);
        else if (manager.setManifest(newer)) {
          logger.info(`Manifeste distant révision ${newer.revision} appliqué`);
        }
      } catch (error: unknown) {
        logger.info('Manifeste distant indisponible, copie locale utilisée', {
          reason: error instanceof Error ? error.message : String(error),
        });
      } finally {
        checking = false;
      }
    };
    // Chaque heure : nouvelle consultation si elle est due, puis nouvel essai des mises à jour
    // reportées (ex. yt-dlp, jamais remplacé pendant un téléchargement).
    const tick = () => void check().finally(() => options.onChecked?.(manager));
    tick();
    setInterval(tick, RECHECK_TIMER_MS).unref();
  }
  return manager;
}
