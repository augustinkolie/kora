import { binaryManifestSchema, binaryNames, platformTargets } from '@app/shared';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import embedded from '../resources/binaries/manifest.json';
import { isCheckDue, MANIFEST_CHECK_INTERVAL_MS } from '../src/core/binaries';
import { fetchNewerManifest, loadLocalManifest } from '../src/core/binaries/manifest';

let dir: string;
let cacheFile: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'manifest-test-'));
  cacheFile = join(dir, 'manifest.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const withRevision = (revision: number) => ({ ...embedded, revision });
const fakeFetch = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('manifeste embarqué', () => {
  const manifest = binaryManifestSchema.parse(embedded);

  it('est valide et décrit chaque binaire', () => {
    expect(Object.keys(manifest.binaries).sort()).toEqual([...binaryNames].sort());
  });

  it('aria2 est embarqué pour toutes les cibles (§5.1)', () => {
    expect(manifest.binaries.aria2.bundled).toBe(true);
    expect(Object.keys(manifest.binaries.aria2.platforms).sort()).toEqual(
      [...platformTargets].sort(),
    );
  });

  it('uniquement des URL HTTPS et des empreintes SHA-256 complètes', () => {
    for (const entry of Object.values(manifest.binaries)) {
      for (const artifact of Object.values(entry.platforms)) {
        expect(artifact.urls.every((url) => url.startsWith('https://'))).toBe(true);
        expect(artifact.sha256).toMatch(/^[0-9a-f]{64}$/);
      }
    }
  });

  it('chaque fichier : miroir du dépôt de binaires d’abord, source officielle ensuite', () => {
    for (const [name, entry] of Object.entries(manifest.binaries)) {
      for (const artifact of Object.values(entry.platforms)) {
        expect(artifact.urls).toHaveLength(2);
        const mirror = new URL(artifact.urls[0]!);
        expect(mirror.hostname).toBe('github.com');
        expect(mirror.pathname).toMatch(/-binaries\/releases\/download\//);
        expect(mirror.pathname).toContain(`/download/${name}-${entry.version}/`);
        expect(artifact.urls[1]).not.toContain('-binaries/');
        // Même nom de fichier sur le miroir et à la source.
        expect(artifact.urls[0]!.split('/').at(-1)).toBe(artifact.urls[1]!.split('/').at(-1));
      }
    }
  });

  it('FFmpeg n’a pas de build Windows 32 bits (voir DECISIONS)', () => {
    expect(manifest.binaries.ffmpeg.platforms['win32-ia32']).toBeUndefined();
  });

  it('refuse une URL non HTTPS hors boucle locale', () => {
    const tampered = structuredClone(embedded) as typeof embedded;
    tampered.binaries.ffmpeg.platforms['win32-x64'].urls = ['http://exemple.com/ffmpeg.zip'];
    expect(binaryManifestSchema.safeParse(tampered).success).toBe(false);
  });
});

describe('loadLocalManifest', () => {
  it('sans cache : le manifeste embarqué', async () => {
    expect((await loadLocalManifest(embedded, cacheFile)).revision).toBe(embedded.revision);
  });

  it('le cache plus récent l’emporte, un cache invalide est ignoré', async () => {
    writeFileSync(cacheFile, JSON.stringify(withRevision(embedded.revision + 1)));
    expect((await loadLocalManifest(embedded, cacheFile)).revision).toBe(embedded.revision + 1);
    writeFileSync(cacheFile, '{ cassé');
    expect((await loadLocalManifest(embedded, cacheFile)).revision).toBe(embedded.revision);
  });

  it('un manifeste embarqué invalide est une erreur', async () => {
    await expect(loadLocalManifest({ revision: 'x' }, cacheFile)).rejects.toThrow(/invalide/);
  });
});

describe('fetchNewerManifest', () => {
  const current = binaryManifestSchema.parse(embedded);

  it('plus récent : renvoyé et mis en cache', async () => {
    const newer = await fetchNewerManifest({
      url: 'https://exemple.invalid/m.json',
      cacheFile,
      current,
      fetchImpl: fakeFetch(withRevision(current.revision + 1)),
    });
    expect(newer?.revision).toBe(current.revision + 1);
    expect(JSON.parse(readFileSync(cacheFile, 'utf8')).revision).toBe(current.revision + 1);
  });

  it('pas plus récent : rien ne change', async () => {
    const result = await fetchNewerManifest({
      url: 'https://exemple.invalid/m.json',
      cacheFile,
      current,
      fetchImpl: fakeFetch(withRevision(current.revision)),
    });
    expect(result).toBeUndefined();
    expect(existsSync(cacheFile)).toBe(false);
  });

  it('réponse invalide ou erreur HTTP : rejet, cache intact', async () => {
    await expect(
      fetchNewerManifest({
        url: 'https://x.invalid',
        cacheFile,
        current,
        fetchImpl: fakeFetch({ revision: 99 }),
      }),
    ).rejects.toThrow(/invalide/);
    await expect(
      fetchNewerManifest({
        url: 'https://x.invalid',
        cacheFile,
        current,
        fetchImpl: fakeFetch({}, 503),
      }),
    ).rejects.toThrow(/503/);
    expect(existsSync(cacheFile)).toBe(false);
  });
});

describe('consultation du manifeste distant', () => {
  const day = MANIFEST_CHECK_INTERVAL_MS;
  it('au plus une fois par 24 h', () => {
    expect(isCheckDue(undefined, 1_000)).toBe(true);
    expect(isCheckDue(10_000, 10_000 + day - 1)).toBe(false);
    expect(isCheckDue(10_000, 10_000 + day)).toBe(true);
  });

  it('horloge revenue en arrière : nouvelle consultation', () => {
    expect(isCheckDue(10_000 + day, 10_000)).toBe(true);
  });
});
