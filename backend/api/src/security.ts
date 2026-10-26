import {
  formatLicenseKey,
  importLicensePrivateKey,
  importLicensePublicKey,
  type LicenseKey,
} from '@app/shared';
import { createHash, createPrivateKey, createPublicKey, randomBytes, randomInt } from 'node:crypto';

/** Empreinte SHA-256 (clés de licence, codes à usage unique) : rien n'est stocké en clair. */
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** Identifiant aléatoire préfixé (« lic_… », « ord_… »). */
export const newId = (prefix: string) => `${prefix}_${randomBytes(12).toString('base64url')}`;

/** Nouvelle clé de licence lisible (80 bits aléatoires). */
export const newLicenseKey = () => formatLicenseKey(new Uint8Array(randomBytes(10)));

/** Code à 6 chiffres (récupération d'une clé). */
export const newOtpCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export interface SigningKeys {
  privateKey: LicenseKey;
  publicKey: LicenseKey;
  /** Clé publique (SPKI en base64) à embarquer dans l'application. */
  publicKeyBase64: string;
}

/** Clés de signature à partir de la clé privée de la configuration (la publique en est déduite). */
export async function loadSigningKeys(privateKeyBase64: string): Promise<SigningKeys> {
  const der = Buffer.from(privateKeyBase64, 'base64');
  const publicKeyBase64 = createPublicKey(
    createPrivateKey({ key: der, format: 'der', type: 'pkcs8' }),
  )
    .export({ format: 'der', type: 'spki' })
    .toString('base64');
  return {
    privateKey: await importLicensePrivateKey(privateKeyBase64),
    publicKey: await importLicensePublicKey(publicKeyBase64),
    publicKeyBase64,
  };
}

export const SIGNING_KEYS = Symbol('SIGNING_KEYS');
