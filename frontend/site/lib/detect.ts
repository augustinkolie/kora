/** Système du visiteur, pour proposer le bon fichier (§11). */
export type DetectedSystem =
  | { kind: 'desktop'; platform: 'win32' | 'linux'; arch: 'x64' | 'ia32' | 'arm64' }
  | { kind: 'mac' }
  | { kind: 'mobile' }
  | { kind: 'unknown' };

export interface HighEntropy {
  platform?: string;
  architecture?: string;
  bitness?: string;
}

/**
 * Déduit le système de l'agent utilisateur et, si le navigateur les fournit (Chromium), des
 * indications précises `architecture` / `bitness`. Sans indication : 64 bits (cas courant).
 */
export function detectSystem(userAgent: string, hints: HighEntropy = {}): DetectedSystem {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return { kind: 'mobile' };
  if (/Macintosh|Mac OS X/i.test(userAgent) || hints.platform === 'macOS') return { kind: 'mac' };
  const windows = /Windows/i.test(userAgent) || hints.platform === 'Windows';
  const linux = !windows && (/Linux|X11|CrOS/i.test(userAgent) || hints.platform === 'Linux');
  if (!windows && !linux) return { kind: 'unknown' };

  let arch: 'x64' | 'ia32' | 'arm64' = 'x64';
  if (hints.architecture === 'arm' || /aarch64|arm64|ARM;/i.test(userAgent)) arch = 'arm64';
  else if (hints.bitness === '32') arch = 'ia32';
  else if (
    windows &&
    !hints.bitness &&
    !/Win64|WOW64|x64|amd64/i.test(userAgent) &&
    /Windows NT/i.test(userAgent)
  ) {
    arch = 'ia32';
  }
  return { kind: 'desktop', platform: windows ? 'win32' : 'linux', arch };
}
