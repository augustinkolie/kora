import { brand } from '@app/shared';
import type { BrowserWindow } from 'electron';
import type { BinaryManager } from '../core/binaries/manager';
import type { DownloadsService } from '../core/downloads/service';
import { AppError } from '../core/errors';
import type { JobQueue } from '../core/jobs/queue';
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
  downloads: DownloadsService;
  /** Application empaquetée : les canaux `dev:*` sont refusés. */
  isPackaged: boolean;
}

/**
 * Handlers : informations, réglages, fenêtre (Phase 0), binaires externes (Phase 1),
 * tâches (Phase 2).
 */
export function createHandlers({
  settings,
  getWindow,
  app,
  modestHardware,
  binaries,
  jobs,
  downloads,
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
    'downloads:open-file': async ({ jobId }) => {
      await downloads.openFile(jobId);
    },
    'downloads:open-folder': async ({ jobId }) => {
      await downloads.openFolder(jobId);
    },
    'downloads:copy-link': ({ jobId }) => {
      downloads.copyLink(jobId);
    },
    'downloads:delete': async (input) => {
      await downloads.delete(input);
    },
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
