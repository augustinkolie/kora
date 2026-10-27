import { brand, windowBackground, type ResolvedTheme } from '@app/shared';
import { BrowserWindow, shell } from 'electron';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Logger } from './core/logger';

/** Où trouver l'UI : serveur Vite en développement, fichier construit en production (§3.2). */
export type UiSource = { kind: 'url'; url: string } | { kind: 'file'; path: string };

export interface MainWindowOptions {
  ui: UiSource;
  preload: string;
  theme: ResolvedTheme;
  logger: Logger;
}

/** Racine d'origine de l'UI : tout appel IPC ou navigation hors de cette racine est refusé. */
export function uiOrigin(ui: UiSource): string {
  if (ui.kind === 'url') return new URL(ui.url).origin + '/';
  return pathToFileURL(dirname(ui.path)).href + '/';
}

export function isUiUrl(ui: UiSource, url: string | undefined): boolean {
  if (!url) return false;
  return url.startsWith(uiOrigin(ui));
}

/** Liens externes : uniquement `https:`, ouverts dans le navigateur du système. */
export function openExternalSafely(url: string, logger: Logger): void {
  try {
    if (new URL(url).protocol === 'https:') {
      void shell.openExternal(url);
      return;
    }
  } catch {
    // URL invalide : refusée ci-dessous.
  }
  logger.warn('Ouverture externe refusée', { url });
}

/** Réglages de sécurité communs à toutes les fenêtres de l'interface (§4.1). */
function securePreferences(ui: UiSource, preload: string) {
  return {
    preload,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    spellcheck: false,
    devTools: ui.kind === 'url',
  };
}

/** Liens externes ouverts dans le navigateur, navigation hors de l'interface refusée. */
function guard(window: BrowserWindow, ui: UiSource, logger: Logger): void {
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url, logger);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (isUiUrl(ui, url)) return;
    event.preventDefault();
    openExternalSafely(url, logger);
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    logger.error('Processus de rendu arrêté', details);
  });
}

/** Charge l'interface, éventuellement sur une route (`progress/<id>`). */
function load(window: BrowserWindow, ui: UiSource, route = ''): void {
  if (ui.kind === 'url') void window.loadURL(route ? `${ui.url}#/${route}` : ui.url);
  else void window.loadFile(ui.path, route ? { hash: `/${route}` } : undefined);
}

/**
 * Petite fenêtre de progression d'un téléchargement lancé depuis le navigateur : cadre natif du
 * système (réduire, fermer) ; la fermer n'arrête pas le téléchargement.
 */
export function createProgressWindow({
  ui,
  preload,
  theme,
  logger,
  jobId,
}: MainWindowOptions & { jobId: string }): BrowserWindow {
  const window = new BrowserWindow({
    width: 480,
    height: 340,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    title: brand.productName,
    show: false,
    backgroundColor: windowBackground[theme],
    webPreferences: securePreferences(ui, preload),
  });
  window.setMenu(null);
  guard(window, ui, logger);
  window.once('ready-to-show', () => window.show());
  load(window, ui, `progress/${encodeURIComponent(jobId)}`);
  return window;
}

export function createMainWindow({ ui, preload, theme, logger }: MainWindowOptions): BrowserWindow {
  const window = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 880,
    minHeight: 560,
    frame: false,
    show: false,
    backgroundColor: windowBackground[theme],
    webPreferences: securePreferences(ui, preload),
  });

  guard(window, ui, logger);
  load(window, ui);
  return window;
}
