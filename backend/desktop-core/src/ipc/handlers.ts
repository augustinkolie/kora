import { brand, type IncomingLink } from '@app/shared';
import type { BrowserWindow } from 'electron';
import { existsSync } from 'node:fs';
import type { BinaryManager } from '../core/binaries/manager';
import type { ConverterService } from '../core/converter/service';
import type { DataSaverService } from '../core/datasaver/service';
import type { ExtensionBridge } from '../core/extension/bridge';
import type { LicenseService } from '../core/license/service';
import type { TrimmerService } from '../core/trimmer/service';
import type { DownloadsService } from '../core/downloads/service';
import { AppError } from '../core/errors';
import type { JobFiles } from '../core/jobs/files';
import type { JobQueue } from '../core/jobs/queue';
import type { MediaService } from '../core/media/service';
import type { SettingsService } from '../core/settings';
import { resolveModestMode } from '../core/system';
import type { IpcHandlers } from './router';

export interface HandlerDeps {
  settings: SettingsService;
  getWindow: () => BrowserWindow | undefined;
  app: { version: string; platform: string; arch: string };
  modestHardware: boolean;
  /** Prêt une fois le manifeste local lu (quelques millisecondes après le démarrage). */
  binaries: Promise<BinaryManager>;
  jobs: JobQueue;
  files: JobFiles;
  downloads: DownloadsService;
  media: MediaService;
  converter: ConverterService;
  trimmer: TrimmerService;
  dataSaver: DataSaverService;
  license: LicenseService;
  /** Commande PRO : page de paiement ouverte dans le navigateur. */
  checkout: (email: string) => Promise<void>;
  /** Extension navigateur : pont local, lien en attente, dossier de l'extension construite. */
  extension: {
    bridge: ExtensionBridge;
    takePending: () => IncomingLink | null;
    folder: (browser: 'chromium' | 'firefox') => string;
    /** Ouvre un dossier dans l'explorateur ; message d'erreur du système, vide si réussi. */
    openFolder: (path: string) => Promise<string>;
  };
  /** Sélecteur de fichiers du système ; les fichiers choisis sont accordés. */
  pickMedia: (multiple: boolean) => Promise<{ paths: string[] }>;
  /** Application empaquetée : les canaux `dev:*` sont refusés. */
  isPackaged: boolean;
}

/**
 * Handlers : informations, réglages, fenêtre (Phase 0), binaires externes (Phase 1),
 * tâches (Phase 2), téléchargements (Phase 3), médias (Phase 4), conversion (Phase 5), découpage (Phase 6), économie de données (Phase 7), licences (Phase 8), extension navigateur (Phase 10).
 */
export function createHandlers({
  settings,
  getWindow,
  app,
  modestHardware,
  binaries,
  jobs,
  files,
  downloads,
  media,
  converter,
  trimmer,
  pickMedia,
  dataSaver,
  license,
  checkout,
  extension,
  isPackaged,
}: HandlerDeps): IpcHandlers {
  return {
    'app:info': () => ({
      productName: brand.productName,
      version: app.version,
      platform: app.platform,
      arch: app.arch,
      modestMode: resolveModestMode(settings.get().modestMode, modestHardware),
      modestHardware,
    }),
    'settings:get': () => settings.get(),
    'settings:set': (patch) => settings.set(patch),
    'window:minimize': () => {
      getWindow()?.minimize();
    },
    'window:toggle-maximize': () => {
      const window = getWindow();
      if (!window) return;
      if (window.isMaximized()) window.unmaximize();
      else window.maximize();
    },
    'window:close': () => {
      getWindow()?.close();
    },
    'window:get-state': () => ({ maximized: getWindow()?.isMaximized() ?? false }),
    'binaries:status': async () => (await binaries).status(),
    'binaries:install': async ({ name }) => {
      const manager = await binaries;
      // L'installation continue en arrière-plan ; son avancement passe par `binaries:state`.
      void manager.install(name);
    },
    'binaries:cancel': async ({ name }) => {
      (await binaries).cancel(name);
    },
    'jobs:list': (input) => jobs.list(input?.module),
    'jobs:pause': ({ jobId }) => {
      jobs.pause(jobId);
    },
    'jobs:resume': ({ jobId }) => {
      jobs.resume(jobId);
    },
    'jobs:cancel': ({ jobId }) => {
      jobs.cancel(jobId);
    },
    'jobs:retry': ({ jobId }) => {
      jobs.retry(jobId);
    },
    'jobs:remove': ({ jobId }) => {
      jobs.remove(jobId);
    },
    'jobs:set-later': ({ jobId, later }) => {
      jobs.setLater(jobId, later);
    },
    'extension:state': () => extension.bridge.state(),
    'extension:new-code': () => extension.bridge.newCode(),
    'extension:open-folder': async ({ browser }) => {
      const folder = extension.folder(browser);
      if (!existsSync(folder)) {
        throw new AppError('NOT_FOUND', 'L’extension n’est pas construite (pnpm build:extension).');
      }
      const failure = await extension.openFolder(folder);
      if (failure) throw new AppError('INTERNAL', failure);
    },
    'extension:take-pending': () => extension.takePending(),
    'license:state': () => license.state(),
    'license:activate': ({ key }) => license.activate(key),
    'license:deactivate': () => license.deactivate(),
    'license:checkout': async ({ email }) => {
      await checkout(email);
    },
    'license:recover-request': async ({ email }) => {
      await license.requestRecovery(email);
    },
    'license:recover-verify': ({ email, code }) => license.verifyRecovery(email, code),
    'datasaver:state': () => dataSaver.state(),
    'datasaver:continue': () => dataSaver.continueAnyway(),
    'jobs:open-file': async ({ jobId }) => {
      await files.openFile(jobId);
    },
    'jobs:open-folder': async ({ jobId }) => {
      await files.openFolder(jobId);
    },
    'jobs:copy-link': ({ jobId }) => {
      files.copyLink(jobId);
    },
    'jobs:delete': async (input) => {
      await files.delete(input);
    },
    'downloads:add': (input) => downloads.add(input),
    'downloads:default-dir': () => ({ path: downloads.defaultDir() }),
    'downloads:pick-directory': async (input) => ({
      path: await downloads.pickDirectory(input?.defaultPath),
    }),
    'downloads:pick-torrent': () => downloads.pickTorrent(),
    'downloads:inspect-magnet': ({ uri }) => downloads.inspectMagnet(uri),
    'downloads:cancel-inspection': ({ uri }) => {
      downloads.cancelInspection(uri);
    },
    'downloads:add-torrent': (input) => downloads.addTorrent(input),
    'media:analyze': ({ url, referer }) => media.analyze(url, referer),
    'media:cancel-analysis': ({ url }) => {
      media.cancelAnalysis(url);
    },
    'media:browsers': () => ({ browsers: media.browsers() }),
    'media:add': (input) => media.add(input),
    'files:pick-media': ({ multiple }) => pickMedia(multiple),
    'converter:inspect': ({ paths }) => converter.inspect(paths),
    'converter:add': (input) => converter.add(input),
    'trimmer:open': ({ path }) => trimmer.open(path),
    'trimmer:thumbnails': ({ path }) => trimmer.thumbnails(path),
    'trimmer:waveform': ({ path }) => trimmer.waveform(path),
    'trimmer:add': (input) => trimmer.add(input),
    'dev:create-test-job': ({ durationMs, priority, failAt }) => {
      if (isPackaged) throw new AppError('PERMISSION', 'Réservé au développement.');
      const count = jobs.list('test').length + 1;
      return jobs.enqueue({
        module: 'test',
        title: `Compteur de test n° ${count}`,
        input: { durationMs, ...(failAt !== undefined ? { failAt } : {}) },
        priority,
      });
    },
  };
}
