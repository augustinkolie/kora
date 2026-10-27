import { z } from 'zod';
import {
  isSendableUrl,
  sendKinds,
  type DownloadRequest,
  type QuickOptions,
} from './extension-values.ts';
import { refererSchema } from './downloads.ts';
import { audioFormats } from './media-values.ts';

export * from './extension-values.ts';

/** Corps de `POST /v1/send`, validé par le serveur local de l'application. */
export const sendRequestSchema = z
  .object({
    url: z.string().refine(isSendableUrl, 'Adresse non prise en charge'),
    kind: z.enum(sendKinds),
    title: z.string().max(300).optional(),
    referer: refererSchema.optional(),
  })
  .strict();

/** Corps de `POST /v1/analyze`. */
export const analyzeRequestSchema = z
  .object({
    url: z.string().refine(isSendableUrl, 'Adresse non prise en charge'),
    referer: refererSchema.optional(),
  })
  .strict();

const sizeSchema = z.number().nonnegative().nullable();

/** Réponse de `POST /v1/analyze` (types dans extension-values.ts, sans zod, pour l'extension). */
export const quickOptionsSchema: z.ZodType<QuickOptions> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('video'),
    title: z.string(),
    site: z.string(),
    duration: z.number().nonnegative().nullable(),
    video: z.array(
      z.object({
        height: z.number().int().positive().nullable(),
        size: sizeSchema,
        ext: z.string(),
      }),
    ),
    audio: z.array(z.object({ format: z.enum(audioFormats), size: sizeSchema })),
  }),
  z.object({ kind: z.literal('file'), name: z.string() }),
  z.object({ kind: z.literal('open'), title: z.string() }),
]);

/** Corps de `POST /v1/download` : qualité choisie dans le menu du bouton. */
export const downloadRequestSchema: z.ZodType<DownloadRequest> = z
  .object({
    url: z.string().refine(isSendableUrl, 'Adresse non prise en charge'),
    title: z.string().min(1).max(500).optional(),
    referer: refererSchema.optional(),
    choice: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('video'), height: z.number().int().min(1).max(8640).nullable() }),
      z.object({ kind: z.literal('audio'), format: z.enum(audioFormats) }),
      z.object({ kind: z.literal('file') }),
    ]),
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
  referer: z.string().optional(),
});
export type IncomingLink = z.infer<typeof incomingLinkSchema>;
