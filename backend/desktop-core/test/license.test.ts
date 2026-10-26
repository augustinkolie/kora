// Licence côté desktop : jeton vérifié hors ligne, tolérance de 21 jours, revalidation, droits.
import {
  generateLicenseKeyPair,
  importLicensePrivateKey,
  signLicenseToken,
  type LicensePayload,
  type LicenseState,
} from '@app/shared';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type Db } from '../src/core/db';
import { LicenseClient } from '../src/core/license/client';
import { EntitlementService } from '../src/core/license/entitlements';
import { LicenseService } from '../src/core/license/service';

const DAY = 86_400_000;
const DEVICE = 'a'.repeat(64);
const START = Date.UTC(2026, 9, 26);

let dir: string;
let db: Db;
let now: number;
let keys: { publicKey: string; privateKey: string };
let calls: string[];
/** Réponse du faux serveur de licences pour chaque route. */
let responder: (
  path: string,
  body: Record<string, unknown>,
) => Promise<{ status: number; body: unknown }>;

async function token(overrides: Partial<LicensePayload> = {}): Promise<string> {
  return signLicenseToken(
    {
      lid: 'lic_1',
      plan: 'pro',
      device: DEVICE,
      iat: now,
      exp: null,
      refreshBefore: now + 21 * DAY,
      ...overrides,
    },
    await importLicensePrivateKey(keys.privateKey),
  );
}

const fakeFetch = (async (url: URL, init: { body: string }) => {
  const path = url.pathname;
  calls.push(path);
  const { status, body } = await responder(path, JSON.parse(init.body) as Record<string, unknown>);
  return new Response(JSON.stringify(body), { status });
}) as unknown as typeof fetch;

function makeService(states: LicenseState[] = []) {
  const entitlements: EntitlementService = new EntitlementService(
    db,
    () => service.entitlements(),
    () => undefined,
    () => new Date(now),
  );
  const service: LicenseService = new LicenseService({
    client: new LicenseClient('http://licences.test/', fakeFetch),
    publicKey: keys.publicKey,
    device: Promise.resolve(DEVICE),
    appVersion: '0.1.0',
    file: join(dir, 'license.bin'),
    // Chiffrement factice réversible : le fichier ne contient jamais le jeton en clair.
    cipher: {
      encrypt: (text) => Buffer.from(text.split('').reverse().join(''), 'utf8'),
      decrypt: (data) => data.toString('utf8').split('').reverse().join(''),
    },
    monthlyUsage: () => entitlements.monthlyConversions(),
    onChange: (state) => states.push(state),
    now: () => now,
  });
  return { service, entitlements };
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'license-test-'));
  db = openDatabase(join(dir, 'data.db'));
  now = START;
  keys = await generateLicenseKeyPair();
  calls = [];
  responder = async () => ({ status: 200, body: { token: await token() } });
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('LicenseService', () => {
  it('activation : jeton vérifié puis enregistré chiffré ; offre PRO, limites levées', async () => {
    const { service } = makeService();
    await service.start();
    expect(service.state()).toMatchObject({ plan: 'free', status: 'free', conversionsLimit: 15 });
    const state = await service.activate(' kora-ab12 cd34-ef56-gh78 ');
    expect(state).toMatchObject({ plan: 'pro', status: 'active', conversionsLimit: null });
    expect(service.entitlements().concurrentDownloads).toBe(8);
    expect(calls).toEqual(['/licenses/activate']);
    const stored = readFileSync(join(dir, 'license.bin'), 'utf8');
    expect(stored).not.toContain((await token()).slice(0, 20));
  });

  it('relance hors ligne : 20 jours = PRO conservé, 22 jours = Gratuit sans perte, retour de PRO en ligne', async () => {
    const first = makeService();
    await first.service.start();
    await first.service.activate('AB12-CD34-EF56-GH78');
    first.service.stop();

    // Serveur injoignable : la revalidation échoue, la licence reste lue hors ligne.
    responder = async () => {
      throw new Error('hors ligne');
    };
    now = START + 20 * DAY;
    const offline = makeService();
    await offline.service.start();
    expect(offline.service.plan()).toBe('pro');
    offline.service.stop();

    now = START + 22 * DAY;
    const late = makeService();
    await late.service.start();
    expect(late.service.state()).toMatchObject({ plan: 'free', status: 'refresh-overdue' });

    // De retour en ligne : revalidation, PRO rétabli.
    responder = async () => ({ status: 200, body: { token: await token() } });
    await late.service.refreshIfDue();
    expect(late.service.plan()).toBe('pro');
    late.service.stop();
  });

  it('revalidation seulement à moins de 7 jours de l’échéance', async () => {
    const { service } = makeService();
    await service.start();
    await service.activate('AB12-CD34-EF56-GH78');
    calls = [];
    now = START + 10 * DAY;
    await service.refreshIfDue();
    expect(calls).toEqual([]);
    now = START + 15 * DAY;
    await service.refreshIfDue();
    expect(calls).toEqual(['/licenses/refresh']);
    service.stop();
  });

  it('licence révoquée par le serveur : retour au Gratuit, jeton effacé', async () => {
    const { service } = makeService();
    await service.start();
    await service.activate('AB12-CD34-EF56-GH78');
    responder = async () => ({
      status: 403,
      body: { code: 'REVOKED', message: 'Cette licence a été désactivée.' },
    });
    now = START + 18 * DAY;
    await service.refreshIfDue();
    expect(service.plan()).toBe('free');
    await expect(() => readFileSync(join(dir, 'license.bin'))).toThrow();
    service.stop();
  });

  it('jeton signé par une autre clé ou pour un autre appareil : refusé', async () => {
    const other = await generateLicenseKeyPair();
    responder = async () => ({
      status: 200,
      body: {
        token: await signLicenseToken(
          { lid: 'x', plan: 'pro', device: DEVICE, iat: now, exp: null, refreshBefore: now + DAY },
          await importLicensePrivateKey(other.privateKey),
        ),
      },
    });
    const { service } = makeService();
    await service.start();
    await expect(service.activate('AB12-CD34-EF56-GH78')).rejects.toThrow('invalide');
    responder = async () => ({
      status: 200,
      body: { token: await token({ device: 'b'.repeat(64) }) },
    });
    await expect(service.activate('AB12-CD34-EF56-GH78')).rejects.toThrow('invalide');
    expect(service.plan()).toBe('free');
    service.stop();
  });

  it('erreur du serveur : message clair transmis ; clé mal formée refusée sans appel', async () => {
    responder = async () => ({
      status: 409,
      body: {
        code: 'OTHER_DEVICE',
        message: 'Cette licence est déjà active sur un autre appareil.',
      },
    });
    const { service } = makeService();
    await service.start();
    await expect(service.activate('AB12-CD34-EF56-GH78')).rejects.toThrow(
      'déjà active sur un autre appareil',
    );
    calls = [];
    await expect(service.activate('pas une clé')).rejects.toThrow('bon format');
    expect(calls).toEqual([]);
    service.stop();
  });
});

describe('EntitlementService', () => {
  it('Gratuit : 15 conversions par mois, playlist de 20, 8 segments ; nouveau mois remis à zéro', async () => {
    const { service, entitlements } = makeService();
    await service.start();
    expect(entitlements.segments(16)).toBe(8);
    expect(() => entitlements.assertPlaylist(20)).not.toThrow();
    expect(() => entitlements.assertPlaylist(21)).toThrow('20 éléments');
    entitlements.consumeConversions(10);
    expect(() => entitlements.consumeConversions(6)).toThrow('Il reste 5 conversions');
    entitlements.consumeConversions(5);
    expect(() => entitlements.consumeConversions(1)).toThrow(
      'Les 15 conversions et découpes gratuites',
    );
    expect(service.state().conversionsUsed).toBe(15);
    now = Date.UTC(2026, 10, 2);
    expect(entitlements.monthlyConversions()).toBe(0);
    service.stop();
  });

  it('PRO : aucune limite', async () => {
    const { service, entitlements } = makeService();
    await service.start();
    await service.activate('AB12-CD34-EF56-GH78');
    expect(entitlements.segments(32)).toBe(32);
    expect(() => entitlements.assertPlaylist(1000)).not.toThrow();
    entitlements.consumeConversions(500);
    service.stop();
  });
});
