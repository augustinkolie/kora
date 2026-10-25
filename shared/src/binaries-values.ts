/**
 * Binaires externes gérés par le BinaryManager (§5), sans dépendance :
 * importable par le frontend sans embarquer zod. Les schémas sont dans binaries.ts.
 */
export const binaryNames = ['aria2', 'ffmpeg', 'yt-dlp', 'whisper'] as const;
export type BinaryName = (typeof binaryNames)[number];

/** Cibles prises en charge : `<process.platform>-<process.arch>` (§13). */
export const platformTargets = ['win32-x64', 'win32-ia32', 'linux-x64', 'linux-arm64'] as const;
export type PlatformTarget = (typeof platformTargets)[number];

/** Nom affiché (nom propre de l'outil, non traduit) et licence, pour l'écran de confirmation. */
export const binaryInfo: Record<BinaryName, { displayName: string; license: string }> = {
  aria2: { displayName: 'aria2', license: 'GPL-2.0' },
  ffmpeg: { displayName: 'FFmpeg', license: 'LGPL-2.1' },
  'yt-dlp': { displayName: 'yt-dlp', license: 'Unlicense' },
  whisper: { displayName: 'whisper.cpp', license: 'MIT' },
};

export const binaryErrorCodes = [
  'network',
  'checksum',
  'disk-full',
  'extract',
  'missing',
  'unknown',
] as const;
export type BinaryErrorCode = (typeof binaryErrorCodes)[number];

/** États exposés à l'interface (§5.3), plus `unsupported` (aucun build pour cette plateforme). */
export type BinaryState =
  | { status: 'absent'; size: number }
  | {
      status: 'downloading';
      bytesDone: number;
      bytesTotal: number;
      /** Octets par seconde. */
      speed: number;
      /** Secondes restantes, si connues. */
      eta?: number | undefined;
    }
  | { status: 'installing' }
  | { status: 'ready'; version: string }
  | { status: 'update-available'; version: string; latestVersion: string; size: number }
  | { status: 'error'; code: BinaryErrorCode; message: string; size: number }
  | { status: 'unsupported' };

export type BinaryStatus = BinaryState['status'];
