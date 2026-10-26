import { describe, expect, it } from 'vitest';
import { brand } from '../src/brand.ts';
import { entitlements, proPrice } from '../src/entitlements.ts';
import {
  formatLicenseKey,
  generateLicenseKeyPair,
  importLicensePrivateKey,
  importLicensePublicKey,
  licenseStatus,
  normalizeLicenseKey,
  signLicenseToken,
  verifyLicenseToken,
  type LicensePayload,
} from '../src/license.ts';

const DAY = 86_400_000;
const payload: LicensePayload = {
  lid: 'lic_1',
  plan: 'pro',
  device: 'appareil-a',
  iat: 1_000 * DAY,
  exp: null,
  refreshBefore: 1_021 * DAY,
};

describe('clés de licence', () => {
  it('format lisible : préfixe de la marque, 4 groupes base32 Crockford', () => {
    const key = formatLicenseKey(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 255]));
    expect(key).toMatch(new RegExp(`^${brand.licenseKeyPrefix}(-[0-9A-HJKMNP-TV-Z]{4}){4}$`));
    expect(formatLicenseKey(new Uint8Array(10))).toBe(
      `${brand.licenseKeyPrefix}-0000-0000-0000-0000`,
    );
  });

  it('saisie tolérante : minuscules, espaces, sans préfixe, O → 0, I et L → 1', () => {
    const key = `${brand.licenseKeyPrefix}-AB12-CD34-EF56-GH78`;
    expect(normalizeLicenseKey(' ab12 cd34-ef56gh78 ')).toBe(key);
    expect(normalizeLicenseKey(`${brand.licenseKeyPrefix.toLowerCase()}-ab12-cd34-ef56-gh78`)).toBe(
      key,
    );
    expect(normalizeLicenseKey('AB12-CD34-EF56-GHO8')).toBe(
      `${brand.licenseKeyPrefix}-AB12-CD34-EF56-GH08`,
    );
    expect(normalizeLicenseKey('IL00-0000-0000-0000')).toBe(
      `${brand.licenseKeyPrefix}-1100-0000-0000-0000`,
    );
  });

  it('saisies impossibles refusées', () => {
    for (const input of ['', 'AB12-CD34', 'AB12-CD34-EF56-GH78-XX', 'AB12-CD34-EF56-GU78']) {
      expect(normalizeLicenseKey(input), input).toBeUndefined();
    }
  });
});

describe('jetons signés Ed25519 (WebCrypto)', () => {
  it('signé par le serveur, vérifié hors ligne avec la clé publique', async () => {
    const keys = await generateLicenseKeyPair();
    const token = await signLicenseToken(payload, await importLicensePrivateKey(keys.privateKey));
    const publicKey = await importLicensePublicKey(keys.publicKey);
    expect(await verifyLicenseToken(token, publicKey)).toEqual(payload);
  });

  it('jeton altéré, mal formé ou signé par une autre clé : refusé', async () => {
    const keys = await generateLicenseKeyPair();
    const other = await generateLicenseKeyPair();
    const token = await signLicenseToken(payload, await importLicensePrivateKey(keys.privateKey));
    const publicKey = await importLicensePublicKey(keys.publicKey);
    const [body = '', signature = ''] = token.split('.');
    const forged = btoa(JSON.stringify({ ...payload, device: 'pirate' })).replace(/=+$/, '');
    for (const bad of [`${forged}.${signature}`, body, `${body}.`, 'n.importe.quoi', '']) {
      expect(await verifyLicenseToken(bad, publicKey), bad.slice(0, 20)).toBeUndefined();
    }
    expect(
      await verifyLicenseToken(token, await importLicensePublicKey(other.publicKey)),
    ).toBeUndefined();
  });

  it('tolérance hors ligne de 21 jours, appareil, expiration', () => {
    expect(licenseStatus(payload, 'appareil-a', 1_020 * DAY)).toBe('valid');
    expect(licenseStatus(payload, 'appareil-a', 1_021 * DAY)).toBe('refresh-overdue');
    expect(licenseStatus(payload, 'appareil-b', 1_001 * DAY)).toBe('other-device');
    expect(licenseStatus({ ...payload, exp: 1_010 * DAY }, 'appareil-a', 1_011 * DAY)).toBe(
      'expired',
    );
  });
});

describe('offres', () => {
  it('PRO toujours au moins aussi généreux que Gratuit ; prix valide pour CinetPay', () => {
    expect(entitlements.pro.concurrentDownloads).toBeGreaterThan(
      entitlements.free.concurrentDownloads,
    );
    expect(entitlements.pro.segments).toBeGreaterThan(entitlements.free.segments);
    expect(entitlements.pro.monthlyConversions).toBeNull();
    expect(proPrice).toEqual({ amount: 75_000, currency: 'GNF' });
    expect(proPrice.amount % 5).toBe(0);
  });
});
