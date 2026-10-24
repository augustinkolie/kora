import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export interface AppPaths {
  /** Dossier de données de l'utilisateur (base, réglages, binaires téléchargés). */
  userData: string;
  logs: string;
  /** Binaires téléchargés à la demande : `bin/<nom>/<version>/` (§5.3). */
  bin: string;
  temp: string;
  database: string;
}

/** Calcule et crée les dossiers de l'application à partir du dossier `userData` d'Electron. */
export function resolvePaths(userData: string): AppPaths {
  const paths: AppPaths = {
    userData,
    logs: join(userData, 'logs'),
    bin: join(userData, 'bin'),
    temp: join(userData, 'temp'),
    database: join(userData, 'data.db'),
  };
  for (const dir of [paths.userData, paths.logs, paths.bin, paths.temp]) {
    mkdirSync(dir, { recursive: true });
  }
  return paths;
}
