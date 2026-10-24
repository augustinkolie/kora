import type { ModestModePreference } from '@app/shared';

export interface HardwareInfo {
  totalMemoryBytes: number;
  logicalCores: number;
}

const GIB = 1024 ** 3;

/**
 * Détection « PC modeste » (§8) : RAM ≤ 4 Go ou ≤ 2 cœurs logiques.
 * Une machine vendue « 4 Go » expose souvent un peu moins (mémoire réservée) : seuil à 4,2 Gio.
 */
export function isModestHardware({ totalMemoryBytes, logicalCores }: HardwareInfo): boolean {
  return totalMemoryBytes <= 4.2 * GIB || logicalCores <= 2;
}

/** Mode effectif : le choix de l'utilisateur l'emporte sur la détection. */
export function resolveModestMode(
  preference: ModestModePreference,
  hardwareIsModest: boolean,
): boolean {
  if (preference === 'on') return true;
  if (preference === 'off') return false;
  return hardwareIsModest;
}
