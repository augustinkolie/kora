import { platformTargets, type PlatformTarget } from '@app/shared';

/** Cible courante (`win32-x64`, `linux-arm64`…), ou `null` si non prise en charge. */
export function currentTarget(
  platform: string = process.platform,
  arch: string = process.arch,
): PlatformTarget | null {
  const target = `${platform}-${arch}`;
  return (platformTargets as readonly string[]).includes(target)
    ? (target as PlatformTarget)
    : null;
}

/** Nom de fichier d'un exécutable sur la plateforme (`ffmpeg` → `ffmpeg.exe` sous Windows). */
export function executableFileName(name: string, platform: string = process.platform): string {
  return platform === 'win32' ? `${name}.exe` : name;
}
