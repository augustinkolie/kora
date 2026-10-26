import { brand } from './brand.ts';

/**
 * Format des clés de licence (§10.2), sans dépendance : `<PRÉFIXE>-XXXX-XXXX-XXXX-XXXX` en
 * base32 Crockford (sans I, L, O, U : aucune confusion à la saisie). La signature et la
 * vérification des jetons sont dans license.ts (Node seulement).
 */

export const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const GROUPS = 4;
const GROUP_LENGTH = 4;

/** Clé lisible à partir de 10 octets aléatoires (80 bits). */
export function formatLicenseKey(random: Uint8Array): string {
  if (random.length < 10) throw new Error('10 octets aléatoires attendus');
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of random.subarray(0, 10)) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  const groups = Array.from({ length: GROUPS }, (_, index) =>
    out.slice(index * GROUP_LENGTH, (index + 1) * GROUP_LENGTH),
  );
  return [brand.licenseKeyPrefix, ...groups].join('-');
}

/**
 * Saisie de l'utilisateur → clé normalisée, ou `undefined` si elle ne peut pas être une clé :
 * majuscules, espaces et tirets libres, préfixe facultatif, O → 0, I et L → 1 (règles Crockford).
 */
export function normalizeLicenseKey(input: string): string | undefined {
  let text = input.toUpperCase().replace(/[\s-]+/g, '');
  const prefix = brand.licenseKeyPrefix.toUpperCase();
  if (text.startsWith(prefix)) text = text.slice(prefix.length);
  text = text.replace(/O/g, '0').replace(/[IL]/g, '1');
  if (text.length !== GROUPS * GROUP_LENGTH) return undefined;
  if ([...text].some((char) => !CROCKFORD.includes(char))) return undefined;
  const groups = Array.from({ length: GROUPS }, (_, index) =>
    text.slice(index * GROUP_LENGTH, (index + 1) * GROUP_LENGTH),
  );
  return [brand.licenseKeyPrefix, ...groups].join('-');
}

/** Contenu signé d'un jeton de licence (§10.2). Dates en millisecondes. */
export interface LicensePayload {
  /** Identifiant de la licence. */
  lid: string;
  plan: 'pro';
  /** Empreinte de l'appareil (identifiant machine haché avec le sel de l'application). */
  device: string;
  iat: number;
  /** `null` : licence à vie. */
  exp: number | null;
  /** Date limite de revalidation (tolérance hors ligne). */
  refreshBefore: number;
}
