import { z } from 'zod';

/** Configuration du serveur de licences, lue une fois dans l'environnement et validée. */
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(3401),
  PUBLIC_URL: z.url(),
  /** Clé privée Ed25519 (PKCS#8 en base64) : jamais dans le dépôt (§10.3). */
  LICENSE_PRIVATE_KEY: z.string().min(40),
  CINETPAY_BASE_URL: z.url().default('https://api-checkout.cinetpay.com'),
  CINETPAY_API_KEY: z.string().default(''),
  CINETPAY_SITE_ID: z.string().default(''),
  CINETPAY_SECRET_KEY: z.string().default(''),
  CHECKOUT_RETURN_URL: z.url(),
  /** Site vitrine (origine) : appels du navigateur autorisés (CORS), page de retour après paiement. */
  SITE_URL: z.url().optional(),
  SMTP_HOST: z.string().default('127.0.0.1'),
  SMTP_PORT: z.coerce.number().int().positive().default(51025),
  MAIL_FROM: z.string().min(3),
  /** Requêtes par minute et par adresse sur les routes publiques. */
  RATE_LIMIT: z.coerce.number().int().positive().default(30),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Configuration invalide (${fields}) : voir backend/api/.env.example`);
  }
  return parsed.data;
}

export const CONFIG = Symbol('CONFIG');
