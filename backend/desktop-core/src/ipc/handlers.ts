import { brand } from '@app/shared';
import type { BrowserWindow } from 'electron';
import type { BinaryManager } from '../core/binaries/manager';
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
