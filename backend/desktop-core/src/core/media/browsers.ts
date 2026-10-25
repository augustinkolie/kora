import { cookieBrowsers, type CookieBrowser } from '@app/shared';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * Dossier de profil de chaque navigateur, là où yt-dlp cherche sa session. Seule la présence du
 * dossier est vérifiée : rien n'y est lu.
 */
export function browserProfileDirs(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): Record<CookieBrowser, string> {
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA ?? join(home, 'AppData', 'Local');
    const roaming = env.APPDATA ?? join(home, 'AppData', 'Roaming');
    return {
      firefox: join(roaming, 'Mozilla', 'Firefox', 'Profiles'),
      edge: join(local, 'Microsoft', 'Edge', 'User Data'),
      chrome: join(local, 'Google', 'Chrome', 'User Data'),
      brave: join(local, 'BraveSoftware', 'Brave-Browser', 'User Data'),
      opera: join(roaming, 'Opera Software', 'Opera Stable'),
      vivaldi: join(local, 'Vivaldi', 'User Data'),
      chromium: join(local, 'Chromium', 'User Data'),
    };
  }
  const config = env.XDG_CONFIG_HOME ?? join(home, '.config');
  return {
    firefox: join(home, '.mozilla', 'firefox'),
    edge: join(config, 'microsoft-edge'),
    chrome: join(config, 'google-chrome'),
    brave: join(config, 'BraveSoftware', 'Brave-Browser'),
    opera: join(config, 'opera'),
    vivaldi: join(config, 'vivaldi'),
    chromium: join(config, 'chromium'),
  };
}

/**
 * Sous Windows, Chrome, Edge et les autres navigateurs Chromium chiffrent leur session pour eux
 * seuls (DPAPI, chiffrement lié à l'application) : yt-dlp ne peut lire que celle de Firefox.
 */
export function usableBrowsers(
  platform: NodeJS.Platform = process.platform,
): readonly CookieBrowser[] {
  return platform === 'win32' ? ['firefox'] : cookieBrowsers;
}

/** Navigateurs installés (dossier de profil présent) et utilisables, dans l'ordre de `cookieBrowsers`. */
export function installedBrowsers(
  dirs: Record<CookieBrowser, string> = browserProfileDirs(),
  platform: NodeJS.Platform = process.platform,
): CookieBrowser[] {
  const usable = usableBrowsers(platform);
  return cookieBrowsers.filter((browser) => usable.includes(browser) && existsSync(dirs[browser]));
}
