import { z } from 'zod';
import { isAbsolutePath, isValidFileName } from './downloads-values.ts';

export * from './downloads-values.ts';

const absolutePath = z.string().min(1).max(1024).refine(isAbsolutePath, 'Chemin absolu attendu');

export const fileNameSchema = z.string().refine(isValidFileName, 'Nom de fichier invalide');

const httpUrl = z.url({ protocol: /^(https?|ftp)$/ });

/**
 * Referer que le navigateur aurait envoyé (page ou cadre d'où vient le lien, transmis par
 * l'extension) : certains serveurs de fichiers et lecteurs vidéo l'exigent.
 */
export const refererSchema = z.url({ protocol: /^https?$/ }).max(4096);

/** Paramètres d'une tâche de téléchargement (entrée de la tâche, §6). */
export const downloadInputSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('uri'),
    url: httpUrl,
    dir: absolutePath,
    /** Nom choisi par l'utilisateur ; sinon déduit de l'URL ou fourni par le serveur. */
    fileName: fileNameSchema.optional(),
    segments: z.number().int().min(1).max(64),
    referer: refererSchema.optional(),
  }),
  z.object({
    kind: z.literal('torrent'),
    /** Copie du `.torrent` dans `userData/torrents/` (métadonnées d'un magnet comprises). */
    torrentFile: absolutePath,
    /** Lien d'origine (magnet ou chemin du fichier), pour « Copier le lien ». */
    source: z.string().max(4096),
    dir: absolutePath,
    /** Indices (à partir de 1) des fichiers choisis ; tous si absent. */
    selectFiles: z.array(z.number().int().positive()).optional(),
  }),
]);
export type DownloadInput = z.infer<typeof downloadInputSchema>;

export const torrentFileEntrySchema = z.object({
  /** Indice aria2 (à partir de 1), utilisé par `select-file`. */
  index: z.number().int().positive(),
  path: z.string(),
  size: z.number().nonnegative(),
});

export const torrentInspectionSchema = z.object({
  inspectionId: z.string(),
  name: z.string(),
  totalSize: z.number().nonnegative(),
  files: z.array(torrentFileEntrySchema),
});
export type TorrentInspection = z.infer<typeof torrentInspectionSchema>;

export const addDownloadsInputSchema = z
  .object({
    urls: z.array(httpUrl).min(1).max(500),
    dir: absolutePath,
    /** Uniquement pour un seul lien. */
    fileName: fileNameSchema.optional(),
    segments: z.number().int().min(1).max(64).default(16),
    /** Uniquement pour un seul lien (reçu de l'extension). */
    referer: refererSchema.optional(),
  })
  .strict()
  .refine((value) => value.fileName === undefined || value.urls.length === 1, {
    message: 'Le renommage ne s’applique qu’à un seul lien.',
    path: ['fileName'],
  })
  .refine((value) => value.referer === undefined || value.urls.length === 1, {
    message: 'Le Referer ne s’applique qu’à un seul lien.',
    path: ['referer'],
  });

export { absolutePath as absolutePathSchema };
