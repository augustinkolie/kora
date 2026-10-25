import type { Job, Language } from '@app/shared';
import { app, clipboard, dialog, Notification, shell, type BrowserWindow } from 'electron';
import type { SystemApi } from './core/downloads/service';
import type { FileSystemApi } from './core/jobs/files';

/** Textes des notifications du système (le processus principal n'a pas l'i18n du frontend). */
const TEXTS: Record<Language, { completed: string; torrent: string; pickFolder: string }> = {
  fr: {
    completed: 'Téléchargement terminé',
    torrent: 'Fichier torrent',
    pickFolder: 'Choisir le dossier',
  },
  en: { completed: 'Download complete', torrent: 'Torrent file', pickFolder: 'Choose the folder' },
};

/** API du système (dialogues, shell, corbeille, presse-papiers, notifications) pour les modules. */
export function createSystemApi(options: {
  getWindow: () => BrowserWindow | undefined;
  language: () => Language;
}): SystemApi & FileSystemApi {
  const texts = () => TEXTS[options.language()];
  return {
    downloadsPath: () => app.getPath('downloads'),

    async pickDirectory(defaultPath) {
      const window = options.getWindow();
      const settings = {
        title: texts().pickFolder,
        properties: ['openDirectory', 'createDirectory'] as Array<
          'openDirectory' | 'createDirectory'
        >,
        ...(defaultPath ? { defaultPath } : {}),
      };
      const result = window
        ? await dialog.showOpenDialog(window, settings)
        : await dialog.showOpenDialog(settings);
      return result.canceled ? null : (result.filePaths[0] ?? null);
    },

    async pickTorrentFile() {
      const window = options.getWindow();
      const settings = {
        properties: ['openFile'] as Array<'openFile'>,
        filters: [{ name: texts().torrent, extensions: ['torrent'] }],
      };
      const result = window
        ? await dialog.showOpenDialog(window, settings)
        : await dialog.showOpenDialog(settings);
      return result.canceled ? null : (result.filePaths[0] ?? null);
    },

    openPath: (path) => shell.openPath(path),
    showItemInFolder: (path) => shell.showItemInFolder(path),
    trashItem: (path) => shell.trashItem(path),
    writeClipboard: (text) => clipboard.writeText(text),

    notifyCompleted(job: Job) {
      if (!Notification.isSupported()) return;
      const notification = new Notification({
        title: texts().completed,
        body: job.title,
        silent: false,
      });
      notification.on('click', () => {
        const window = options.getWindow();
        if (!window) return;
        if (window.isMinimized()) window.restore();
        window.show();
        window.focus();
      });
      notification.show();
    },
  };
}
