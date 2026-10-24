import { brand } from '@app/shared';
import type { BrowserWindow } from 'electron';
import type { SettingsService } from '../core/settings';
import { resolveModestMode } from '../core/system';
import type { IpcHandlers } from './router';

export interface HandlerDeps {
  settings: SettingsService;
  getWindow: () => BrowserWindow | undefined;
  app: { version: string; platform: string; arch: string };
  modestHardware: boolean;
}

/** Handlers de la Phase 0 : informations, réglages, fenêtre. */
export function createHandlers({
  settings,
  getWindow,
  app,
  modestHardware,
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
  };
}
