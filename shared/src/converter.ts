import { z } from 'zod';
import { absolutePathSchema } from './downloads.ts';
import { conversionFormats, conversionQualities } from './presets/index.ts';

export * from './presets/index.ts';

export const conversionFormatSchema = z.enum(conversionFormats);
export const conversionQualitySchema = z.enum(conversionQualities);

/** Fichiers ajoutés en une fois au plus (dépôt ou sélection). */
export const CONVERTER_BATCH_MAX = 200;

/** Description d'un fichier lue par `ffprobe` (§7.3). */
export const mediaProbeSchema = z.object({
  path: z.string(),
  name: z.string(),
  size: z.number().nonnegative(),
  /** Secondes ; `null` si inconnue. */
  duration: z.number().nonnegative().nullable(),
  video: z
    .object({ codec: z.string(), width: z.number().int(), height: z.number().int() })
    .nullable(),
  audio: z
    .object({
      codec: z.string(),
      channels: z.number().int().nullable(),
      sampleRate: z.number().int().nullable(),
    })
    .nullable(),
  /** Fichier illisible : message clair, le fichier n'est pas convertible. */
  error: z.string().optional(),
});
export type MediaProbe = z.infer<typeof mediaProbeSchema>;

/** Paramètres d'une tâche de conversion (entrée de la tâche, §6). */
export const conversionInputSchema = z.object({
  source: absolutePathSchema,
  format: conversionFormatSchema,
  quality: conversionQualitySchema,
  /** Dossier de destination ; celui du fichier d'origine si absent. */
  dir: absolutePathSchema.optional(),
  /** Hauteur de la vidéo source (estimation, affichage). */
  sourceHeight: z.number().int().positive().nullable().optional(),
});
export type ConversionInput = z.infer<typeof conversionInputSchema>;

export const addConversionsInputSchema = z
  .object({
    paths: z.array(absolutePathSchema).min(1).max(CONVERTER_BATCH_MAX),
    format: conversionFormatSchema,
    quality: conversionQualitySchema,
    /** `null` : à côté de chaque fichier d'origine. */
    dir: absolutePathSchema.nullable(),
  })
  .strict();

/** Fichiers déposés sur une zone de l'interface (lus par le preload, vérifiés par le backend). */
export const droppedFilesSchema = z.object({
  target: z.string().min(1).max(64),
  paths: z.array(z.string()),
});
