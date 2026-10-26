import type { Job, Language } from '@app/shared';
import { app, clipboard, dialog, Notification, shell, type BrowserWindow } from 'electron';
import type { SystemApi } from './core/downloads/service';
import type { FileSystemApi } from './core/jobs/files';

/** Textes des notifications du système (le processus principal n'a pas l'i18n du frontend). */
const TEXTS: Record<
  Language,
  {
    completed: string;
    converted: string;
    trimmed: string;
    budgetTitle: string;
    budgetBody: string;
    torrent: string;
    pickFolder: string;
    pickMedia: string;
    pickOne: string;
    media: string;
  }
> = {
  fr: {
    completed: 'Téléchargement terminé',
    converted: 'Conversion terminée',
    trimmed: 'Extrait prêt',
    budgetTitle: 'Budget data presque atteint',
    budgetBody: '80 % du budget utilisé. À 100 %, les téléchargements se mettront en pause.',
    torrent: 'Fichier torrent',
    pickFolder: 'Choisir le dossier',
    pickMedia: 'Choisir des fichiers',
    pickOne: 'Choisir un fichier à découper',
    media: 'Vidéos et audios',
  },
  en: {
    completed: 'Download complete',
    converted: 'Conversion complete',
    trimmed: 'Clip ready',
    budgetTitle: 'Data budget almost reached',
    budgetBody: '80% of the budget used. At 100%, downloads will pause.',
    torrent: 'Torrent file',
    pickFolder: 'Choose the folder',
    pickMedia: 'Choose files',
    pickOne: 'Choose a file to trim',
    media: 'Videos and audio',
  },
};

/** Extensions proposées par le sélecteur du module Conversion (« Tous les fichiers » en plus). */
const MEDIA_EXTENSIONS = [
  'mp4',
  'mkv',
  'webm',
  'mov',
  'avi',
  'wmv',
  'flv',
  '3gp',
  'm4v',
  'mpg',
  'mpeg',
  'ts',
  'ogv',
  'mp3',
  'm4a',
  'aac',
  'wav',
  'ogg',
  'oga',
  'opus',
  'flac',
  'wma',
  'amr',
];

/** API du système (dialogues, shell, corbeille, presse-papiers, notifications) pour les modules. */
export function createSystemApi(options: {
  getWindow: () => BrowserWindow | undefined;
  language: () => Language;
}): SystemApi &
  FileSystemApi & {
    pickMediaFiles: (multiple: boolean) => Promise<string[]>;
    notifyBudget: (used: number, bytes: number) => void;
  } {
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

    async pickMediaFiles(multiple: boolean) {
      const window = options.getWindow();
      const settings = {
        title: multiple ? texts().pickMedia : texts().pickOne,
        properties: (multiple ? ['openFile', 'multiSelections'] : ['openFile']) as Array<
          'openFile' | 'multiSelections'
        >,
        filters: [
          { name: texts().media, extensions: MEDIA_EXTENSIONS },
          { name: '*', extensions: ['*'] },
        ],
      };
      const result = window
        ? await dialog.showOpenDialog(window, settings)
        : await dialog.showOpenDialog(settings);
      return result.canceled ? [] : result.filePaths;
    },

    openPath: (path) => shell.openPath(path),
    showItemInFolder: (path) => shell.showItemInFolder(path),
    trashItem: (path) => shell.trashItem(path),
    writeClipboard: (text) => clipboard.writeText(text),

    notifyBudget() {
      if (!Notification.isSupported()) return;
      new Notification({ title: texts().budgetTitle, body: texts().budgetBody }).show();
    },

    notifyCompleted(job: Job) {
      if (!Notification.isSupported()) return;
      const notification = new Notification({
        title:
          job.module === 'converter'
            ? texts().converted
            : job.module === 'trimmer'
              ? texts().trimmed
              : texts().completed,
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
