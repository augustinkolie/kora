import { z } from 'zod';
import { absolutePathSchema, refererSchema } from './downloads.ts';
import { audioFormats, MEDIA_PLAYLIST_MAX } from './media-values.ts';

export * from './media-values.ts';

/** Lien d'une page ou d'un média, analysé par yt-dlp. */
export const mediaUrlSchema = z.url({ protocol: /^https?$/ }).max(8192);

export const audioFormatSchema = z.enum(audioFormats);

export const mediaChoiceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('video'), height: z.number().int().min(1).max(8640).nullable() }),
  z.object({ kind: z.literal('audio'), format: audioFormatSchema }),
]);

/** Taille en octets ; `null` si ni le site ni le serveur ne la donnent. */
const sizeSchema = z.number().nonnegative().nullable();

export const videoOptionSchema = z.object({
  /** `null` : le site ne donne pas la définition (une seule qualité, « la meilleure »). */
  height: z.number().int().positive().nullable(),
  size: sizeSchema,
  /** Extension du fichier final (`mp4` après fusion). */
  ext: z.string(),
  fps: z.number().positive().optional(),
});
export type VideoOption = z.infer<typeof videoOptionSchema>;

export const audioOptionSchema = z.object({ format: audioFormatSchema, size: sizeSchema });
export type AudioOption = z.infer<typeof audioOptionSchema>;

export const playlistEntrySchema = z.object({
  url: z.string(),
  title: z.string(),
  /** Secondes. */
  duration: z.number().nonnegative().nullable(),
});
export type PlaylistEntry = z.infer<typeof playlistEntrySchema>;

/** Résultat de l'analyse d'un lien (§7.2) : une vidéo et ses qualités, ou une playlist. */
export const mediaAnalysisSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('video'),
    url: z.string(),
    title: z.string(),
    /** Nom du site (extracteur yt-dlp). */
    site: z.string(),
    uploader: z.string().nullable(),
    duration: z.number().nonnegative().nullable(),
    /** De la meilleure à la moins bonne. */
    video: z.array(videoOptionSchema),
    audio: z.array(audioOptionSchema),
    /** Referer avec lequel le lien a été analysé, à reprendre pour le télécharger. */
    referer: refererSchema.optional(),
  }),
  z.object({
    kind: z.literal('playlist'),
    url: z.string(),
    title: z.string(),
    site: z.string(),
    entries: z.array(playlistEntrySchema),
    /** La playlist compte plus d'éléments que la limite affichée. */
    truncated: z.boolean(),
    referer: refererSchema.optional(),
  }),
]);
export type MediaAnalysis = z.infer<typeof mediaAnalysisSchema>;

/** Paramètres d'une tâche Médias (entrée de la tâche, §6). */
export const mediaInputSchema = z.object({
  url: mediaUrlSchema,
  dir: absolutePathSchema,
  choice: mediaChoiceSchema,
  /** Page qui intègre la vidéo (lecteur dans un cadre), si l'extension l'a transmise. */
  referer: refererSchema.optional(),
});
export type MediaInput = z.infer<typeof mediaInputSchema>;

export const addMediaInputSchema = z
  .object({
    /** Une vidéo, ou les éléments cochés d'une playlist : une tâche par élément. */
    items: z
      .array(
        z
          .object({
            url: mediaUrlSchema,
            title: z.string().min(1).max(500),
            referer: refererSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(MEDIA_PLAYLIST_MAX),
    dir: absolutePathSchema,
    choice: mediaChoiceSchema,
  })
  .strict();
