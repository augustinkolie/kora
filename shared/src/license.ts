import type { LicensePayload } from './license-values.ts';

export * from './license-values.ts';

/**
 * Jetons de licence signés Ed25519 (§10.2) : `base64url(contenu JSON) + '.' + base64url(signature)`.
 * WebCrypto standard (`crypto.subtle`), présent dans Node et Chromium : aucune dépendance.
 * Clés en base64 : SPKI (publique, embarquée dans l'application) et PKCS#8 (privée, serveur).
 */

const ALGORITHM = { name: 'Ed25519' } as const;

/** Clé WebCrypto (type déduit de `crypto.subtle`, valable sous Node comme dans un navigateur). */
export type LicenseKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const normalized = text.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  const binary = atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Clé publique Ed25519 (SPKI en base64) importée pour la vérification. */
export function importLicensePublicKey(spkiBase64: string): Promise<LicenseKey> {
  return crypto.subtle.importKey('spki', fromBase64(spkiBase64), ALGORITHM, false, ['verify']);
}

/** Clé privée Ed25519 (PKCS#8 en base64) importée pour la signature, côté serveur uniquement. */
export function importLicensePrivateKey(pkcs8Base64: string): Promise<LicenseKey> {
  return crypto.subtle.importKey('pkcs8', fromBase64(pkcs8Base64), ALGORITHM, false, ['sign']);
}

/** Nouvelle paire de clés (base64) : script de génération et tests. */
export async function generateLicenseKeyPair(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = (await crypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify'])) as {
    publicKey: LicenseKey;
    privateKey: LicenseKey;
  };
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const plain = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
  return { publicKey: plain(spki), privateKey: plain(pkcs8) };
}

function isPayload(value: unknown): value is LicensePayload {
  if (typeof value !== 'object' || value === null) return false;
  const payload = value as Record<string, unknown>;
  return (
    typeof payload.lid === 'string' &&
    payload.plan === 'pro' &&
    typeof payload.device === 'string' &&
    typeof payload.iat === 'number' &&
    (payload.exp === null || typeof payload.exp === 'number') &&
    typeof payload.refreshBefore === 'number'
  );
}

/** Signe un jeton avec la clé privée (serveur de licences). */
export async function signLicenseToken(
  payload: LicensePayload,
  privateKey: LicenseKey,
): Promise<string> {
  const body = new TextEncoder().encode(JSON.stringify(payload));
  const signature = new Uint8Array(await crypto.subtle.sign(ALGORITHM, privateKey, body));
  return `${toBase64Url(body)}.${toBase64Url(signature)}`;
}

/**
 * Vérifie la signature avec la clé publique embarquée et renvoie le contenu, ou `undefined` pour
 * tout jeton altéré, mal formé ou signé par une autre clé. Entièrement hors ligne.
 */
export async function verifyLicenseToken(
  token: string,
  publicKey: LicenseKey,
): Promise<LicensePayload | undefined> {
  const parts = token.split('.');
  if (parts.length !== 2) return undefined;
  const [body = '', signature = ''] = parts;
  try {
    const data = fromBase64(body);
    const valid = await crypto.subtle.verify(ALGORITHM, publicKey, fromBase64(signature), data);
    if (!valid) return undefined;
    const payload: unknown = JSON.parse(new TextDecoder().decode(data));
    return isPayload(payload) ? payload : undefined;
  } catch {
    return undefined;
  }
}

/** État d'un jeton vérifié à une date donnée (tolérance hors ligne, expiration, appareil). */
export function licenseStatus(
  payload: LicensePayload,
  device: string,
  now: number,
): 'valid' | 'refresh-overdue' | 'expired' | 'other-device' {
  if (payload.device !== device) return 'other-device';
  if (payload.exp !== null && now >= payload.exp) return 'expired';
  if (now >= payload.refreshBefore) return 'refresh-overdue';
  return 'valid';
}
