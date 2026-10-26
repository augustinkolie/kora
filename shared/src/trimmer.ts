import { z } from 'zod';
import { mediaProbeSchema } from './converter.ts';
import { absolutePathSchema } from './downloads.ts';

export * from './timecode.ts';

export const trimModes = ['fast', 'precise'] as const;
export type TrimMode = (typeof trimModes)[number];
export const trimModeSchema = z.enum(trimModes);

/** Durée minimale d'un extrait (secondes). */
export const MIN_CLIP_SECONDS = 0.1;

/** Fichier ouvert dans le module Découpage : description et adresse de lecture opaque. */
export const trimmerMediaSchema = z.object({
  probe: mediaProbeSchema,
  /** `<id>-media://media/<jeton>` : lisible par `<video>` / `<audio>`, sans chemin. */
  url: z.string(),
});
export type TrimmerMedia = z.infer<typeof trimmerMediaSchema>;

/** Paramètres d'une tâche de découpe (entrée de la tâche, §6). */
export const trimInputSchema = z
  .object({
    source: absolutePathSchema,
    /** Secondes, au centième. */
    start: z.number().nonnegative(),
    end: z.number().positive(),
    mode: trimModeSchema,
    /** Dossier de destination ; celui du fichier d'origine si absent. */
    dir: absolutePathSchema.optional(),
  })
  .refine((value) => value.end - value.start >= MIN_CLIP_SECONDS, {
    message: 'L’extrait est trop court.',
    path: ['end'],
  });
export type TrimInput = z.infer<typeof trimInputSchema>;

export const addTrimInputSchema = z
  .object({
    source: absolutePathSchema,
    start: z.number().nonnegative(),
    end: z.number().positive(),
    mode: trimModeSchema,
    /** `null` : à côté du fichier d'origine. */
    dir: absolutePathSchema.nullable(),
  })
  .strict()
  .refine((value) => value.end - value.start >= MIN_CLIP_SECONDS, {
    message: 'L’extrait est trop court.',
    path: ['end'],
  });
