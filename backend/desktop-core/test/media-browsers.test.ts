// Session de navigateur prêtée à yt-dlp : détection des navigateurs, arguments, messages.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { analyzeArgs, downloadArgs } from '../src/core/media/args';
import { browserProfileDirs, installedBrowsers } from '../src/core/media/browsers';
import { mediaFailure } from '../src/core/media/errors';

let home: string | undefined;
afterEach(() => {
  if (home) rmSync(home, { recursive: true, force: true });
  home = undefined;
});

describe('navigateurs installés', () => {
  it('Windows : présence du dossier de profil seulement', () => {
    home = mkdtempSync(join(tmpdir(), 'browsers-'));
    const env = { LOCALAPPDATA: join(home, 'Local'), APPDATA: join(home, 'Roaming') };
    const dirs = browserProfileDirs('win32', env, home);
    mkdirSync(dirs.firefox, { recursive: true });
    mkdirSync(dirs.chrome, { recursive: true });
    // Chrome est installé mais sa session est illisible sous Windows : seul Firefox est proposé.
    expect(installedBrowsers(dirs, 'win32')).toEqual(['firefox']);
    expect(installedBrowsers(dirs, 'linux')).toEqual(['firefox', 'chrome']);
  });

  it('Linux : dossiers de configuration habituels', () => {
    const dirs = browserProfileDirs('linux', {}, '/home/ama');
    expect(dirs.firefox).toBe(join('/home/ama', '.mozilla', 'firefox'));
    expect(dirs.chrome).toBe(join('/home/ama', '.config', 'google-chrome'));
  });
});

describe('arguments de yt-dlp', () => {
  const download = (browser: 'firefox' | null) =>
    downloadArgs({
      url: 'https://exemple.invalid/v',
      choice: { kind: 'video', height: 720 },
      dir: '/videos',
      cacheDir: '/cache',
      aria2Path: '/bin/aria2c',
      ffmpegDir: '/bin',
      pathFile: '/work/x.path',
      speedLimit: 0,
      browser,
    });

  it('aucune session par défaut', () => {
    expect(analyzeArgs('https://exemple.invalid/v', '/cache')).not.toContain(
      '--cookies-from-browser',
    );
    expect(download(null)).not.toContain('--cookies-from-browser');
  });

  it('session choisie : passée à l’analyse et au téléchargement, lien toujours après `--`', () => {
    for (const args of [
      analyzeArgs('https://exemple.invalid/v', '/cache', 'firefox'),
      download('firefox'),
    ]) {
      const index = args.indexOf('--cookies-from-browser');
      expect(args[index + 1]).toBe('firefox');
      expect(args.at(-2)).toBe('--');
    }
  });
});

describe('messages', () => {
  const bot = readFileSync(join(__dirname, 'fixtures', 'yt-dlp', 'youtube-bot.stderr.txt'), 'utf8')
    .split(/\r?\n/)
    .filter(Boolean);

  it('vérification « robot » sans session : la session est proposée', () => {
    expect(mediaFailure(bot)).toMatchObject({ code: 'BOT_CHECK', ipcCode: 'AUTH_REQUIRED' });
    expect(mediaFailure(bot).message).toContain('session de votre navigateur');
  });

  it('vérification « robot » avec session : se connecter à YouTube dans ce navigateur', () => {
    expect(mediaFailure(bot, 'Firefox').message).toContain('dans Firefox, connectez-vous');
  });

  it('session chiffrée par Chrome ou Edge (messages réels) : Firefox conseillé', () => {
    const failure = mediaFailure(
      [
        'ERROR: Could not copy Chrome cookie database. See  https://github.com/yt-dlp/yt-dlp/issues/7271  for more info',
      ],
      'Google Chrome',
    );
    expect(failure).toMatchObject({ code: 'COOKIES', ipcCode: 'AUTH_REQUIRED' });
    expect(failure.message).toContain('Choisissez Firefox');
    expect(
      mediaFailure(
        [
          'ERROR: Failed to decrypt with DPAPI. See  https://github.com/yt-dlp/yt-dlp/issues/10927  for more info',
        ],
        'Microsoft Edge',
      ).message,
    ).toBe(
      'Microsoft Edge protège sa session : elle ne peut pas être utilisée. Choisissez Firefox, connecté à votre compte YouTube.',
    );
    // Profil introuvable : message général.
    expect(
      mediaFailure(['ERROR: could not find firefox cookies database in /profils'], 'Firefox')
        .message,
    ).toContain('La session de Firefox n’a pas pu être utilisée');
  });

  it('fichier temporaire disparu (cas réel, Windows) : pas un problème de réseau', () => {
    const failure = mediaFailure([
      "ERROR: Unable to download video: [WinError 2] Le fichier spécifié est introuvable: 'C:\\Users\\x\\Downloads\\🚀 Node.js [w_RIcUZspBI].f140-1.m4a.part'",
    ]);
    expect(failure.code).toBe('FILE_MISSING');
    expect(failure.message).toContain('Relancez la tâche');
  });
});
