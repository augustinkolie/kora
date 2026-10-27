import { z } from 'zod';
import { isSendableUrl, sendKinds } from './extension-values.ts';

export * from './extension-values.ts';

/** Corps de `POST /v1/send`, validé par le serveur local de l'application. */
export const sendRequestSchema = z
  .object({
    url: z.string().refine(isSendableUrl, 'Adresse non prise en charge'),
    kind: z.enum(sendKinds),
    title: z.string().max(300).optional(),
  })
  .strict();

/** État du pont dans Réglages → Intégration navigateurs. */
export const extensionStateSchema = z.object({
  port: z.number().int(),
  /** Serveur à l'écoute ; faux si le port est occupé par un autre programme. */
  running: z.boolean(),
  code: z.string(),
  /** Dernière réception d'un lien (horodatage), pour confirmer que l'extension est reliée. */
  lastSeenAt: z.number().nullable(),
});
export type ExtensionState = z.infer<typeof extensionStateSchema>;

/** Lien reçu de l'extension, à ouvrir dans un module. */
export const incomingLinkSchema = z.object({
  target: z.enum(['downloads', 'media']),
  url: z.string(),
  title: z.string().optional(),
});
export type IncomingLink = z.infer<typeof incomingLinkSchema>;
