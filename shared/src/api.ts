import { z } from 'zod';

/**
 * Contrat HTTP du serveur de licences (§10.3) : requêtes et réponses validées par le serveur et
 * par le desktop. Les clés et jetons sont vérifiés en plus par leur format propre (license.ts).
 */

const email = z.email().max(254);
/** Empreinte d'appareil (SHA-256 en hexadécimal). */
const device = z.string().regex(/^[0-9a-f]{64}$/);
const token = z.string().min(20).max(2048);

/** `lang` : achat depuis le site, page de retour dans cette langue (absent : depuis l'application). */
export const checkoutRequestSchema = z
  .object({ email, lang: z.enum(['fr', 'en']).optional() })
  .strict();
export const checkoutResponseSchema = z.object({ orderId: z.string(), paymentUrl: z.url() });

export const activateRequestSchema = z
  .object({ key: z.string().min(16).max(64), device, appVersion: z.string().max(32) })
  .strict();
export const tokenResponseSchema = z.object({ token });

export const tokenRequestSchema = z.object({ token }).strict();

export const recoverRequestSchema = z.object({ email }).strict();
export const recoverVerifySchema = z.object({ email, code: z.string().regex(/^\d{6}$/) }).strict();
export const recoverResponseSchema = z.object({ key: z.string() });

export const releaseSchema = z.object({
  version: z.string(),
  platform: z.string(),
  arch: z.string(),
  url: z.url(),
  size: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export const releasesResponseSchema = z.object({
  version: z.string().nullable(),
  files: z.array(releaseSchema),
});
export type Release = z.infer<typeof releaseSchema>;
export type ReleasesResponse = z.infer<typeof releasesResponseSchema>;

/** Erreur renvoyée par le serveur : code stable et message affichable (français). */
export const apiErrorSchema = z.object({
  code: z.enum([
    'VALIDATION',
    'NOT_FOUND',
    'INVALID_KEY',
    'REVOKED',
    'OTHER_DEVICE',
    'TRANSFER_LIMIT',
    'INVALID_TOKEN',
    'INVALID_CODE',
    'PAYMENT',
    'RATE_LIMIT',
    'INTERNAL',
  ]),
  message: z.string(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

/** État de la licence dans l'application (page Licence, invitations PRO). */
export const licenseStateSchema = z.object({
  plan: z.enum(['free', 'pro']),
  /**
   * `free` : aucune licence ; `active` : PRO ; `refresh-overdue` : PRO suspendu, aucune
   * revalidation depuis plus de 21 jours (retour au Gratuit sans perte, PRO rétabli dès la
   * prochaine connexion).
   */
  status: z.enum(['free', 'active', 'refresh-overdue']),
  /** Date limite de revalidation (ms), si une licence est enregistrée. */
  refreshBefore: z.number().nullable(),
  /** Conversions et découpes du mois (offre Gratuit). */
  conversionsUsed: z.number().int().nonnegative(),
  conversionsLimit: z.number().int().nullable(),
  /** Le service des licences est joignable depuis cette installation (adresse configurée). */
  serviceAvailable: z.boolean(),
});
export type LicenseState = z.infer<typeof licenseStateSchema>;
