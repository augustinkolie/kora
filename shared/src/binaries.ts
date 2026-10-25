import { z } from 'zod';
import {
  binaryErrorCodes,
  binaryNames,
  platformTargets,
  type BinaryName,
  type BinaryState,
} from './binaries-values.ts';

export * from './binaries-values.ts';

export const binaryNameSchema = z.enum(binaryNames);
export const platformTargetSchema = z.enum(platformTargets);

/** HTTPS uniquement ; HTTP accepté seulement en boucle locale (serveur de test). */
const artifactUrlSchema = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1');
}, 'URL HTTPS attendue');

/** Fichier publié pour une plateforme : plusieurs URL possibles (miroirs, voir DECISIONS). */
export const binaryArtifactSchema = z.object({
  urls: z.array(artifactUrlSchema).min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  size: z.number().int().positive(),
  archive: z.enum(['zip', 'tar.xz', 'tar.gz', 'none']),
});
export type BinaryArtifact = z.infer<typeof binaryArtifactSchema>;

export const binaryEntrySchema = z.object({
  version: z.string().min(1),
  /** Embarqué dans l'installateur (aria2) plutôt que téléchargé à la demande. */
  bundled: z.boolean(),
  /** Exécutables à trouver dans l'archive, sans extension (`.exe` ajouté sous Windows). */
  executables: z.array(z.string().regex(/^[\w.-]+$/)).min(1),
  platforms: z.partialRecord(platformTargetSchema, binaryArtifactSchema),
});
export type BinaryEntry = z.infer<typeof binaryEntrySchema>;

/** Manifeste des binaires (§5.2). `revision` croissante : la plus récente l'emporte. */
export const binaryManifestSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().positive(),
  published: z.string(),
  binaries: z.record(binaryNameSchema, binaryEntrySchema),
});
export type BinaryManifest = z.infer<typeof binaryManifestSchema>;

export const binaryStateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('absent'), size: z.number().nonnegative() }),
  z.object({
    status: z.literal('downloading'),
    bytesDone: z.number().nonnegative(),
    bytesTotal: z.number().nonnegative(),
    speed: z.number().nonnegative(),
    eta: z.number().nonnegative().optional(),
  }),
  z.object({ status: z.literal('installing') }),
  z.object({ status: z.literal('ready'), version: z.string() }),
  z.object({
    status: z.literal('update-available'),
    version: z.string(),
    latestVersion: z.string(),
    size: z.number().nonnegative(),
  }),
  z.object({
    status: z.literal('error'),
    code: z.enum(binaryErrorCodes),
    message: z.string(),
    size: z.number().nonnegative(),
  }),
  z.object({ status: z.literal('unsupported') }),
]) satisfies z.ZodType<BinaryState>;

export const binaryStatesSchema = z.record(binaryNameSchema, binaryStateSchema);
export type BinaryStates = Record<BinaryName, BinaryState>;
