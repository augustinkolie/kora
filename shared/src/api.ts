import { z } from 'zod';

/**
 * Contrat HTTP du serveur de licences (§10.3) : requêtes et réponses validées par le serveur et
 * par le desktop. Les clés et jetons sont vérifiés en plus par leur format propre (license.ts).
 */

const email = z.email().max(254);
/** Empreinte d'appareil (SHA-256 en hexadécimal). */
const device = z.string().regex(/^[0-9a-f]{64}$/);
const token = z.string().min(20).max(2048);

export const checkoutRequestSchema = z.object({ email }).strict();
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
