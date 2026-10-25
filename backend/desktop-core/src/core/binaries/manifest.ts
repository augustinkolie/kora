import { binaryManifestSchema, type BinaryManifest } from '@app/shared';
import { readFile, rename, writeFile } from 'node:fs/promises';

function parse(value: unknown): BinaryManifest | undefined {
  const result = binaryManifestSchema.safeParse(value);
  return result.success ? result.data : undefined;
}

/**
 * Manifeste local, disponible immédiatement au démarrage : le plus récent (`revision`) entre
 * la copie embarquée dans l'application et le cache du dernier manifeste distant valide.
 */
export async function loadLocalManifest(
  embedded: unknown,
  cacheFile: string,
): Promise<BinaryManifest> {
  const fromApp = parse(embedded);
  if (!fromApp) throw new Error('Manifeste embarqué invalide');
  let cached: BinaryManifest | undefined;
  try {
    cached = parse(JSON.parse(await readFile(cacheFile, 'utf8')));
  } catch {
    cached = undefined;
  }
  return cached && cached.revision > fromApp.revision ? cached : fromApp;
}

export interface RemoteManifestOptions {
  url: string;
  cacheFile: string;
  current: BinaryManifest;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Consulte le manifeste distant (§5.2). Renvoie le nouveau manifeste s'il est valide et plus
 * récent (et le met en cache), sinon `undefined`. Lève une erreur si le serveur est injoignable.
 */
export async function fetchNewerManifest({
  url,
  cacheFile,
  current,
  fetchImpl = fetch,
  timeoutMs = 8000,
}: RemoteManifestOptions): Promise<BinaryManifest | undefined> {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const remote = parse(await response.json());
  if (!remote) throw new Error('manifeste distant invalide');
  if (remote.revision <= current.revision) return undefined;
  await writeFile(`${cacheFile}.tmp`, JSON.stringify(remote));
  await rename(`${cacheFile}.tmp`, cacheFile);
  return remote;
}
