import { z } from 'zod';

/**
 * Modules qui produisent des tâches longues (§6). `test` : tâche factice de développement
 * (Phase 2), refusée par l'application empaquetée.
 */
export const jobModuleSchema = z.enum([
  'downloads',
  'media',
  'converter',
  'trimmer',
  'transcription',
  'files',
  'test',
]);
export type JobModule = z.infer<typeof jobModuleSchema>;

export const jobStatusSchema = z.enum([
  'queued',
  'running',
  'paused',
  'completed',
  'failed',
  'canceled',
]);
export type JobStatus = z.infer<typeof jobStatusSchema>;

/** Statuts définitifs : la tâche ne s'exécutera plus sans action de l'utilisateur. */
export const finishedJobStatuses: readonly JobStatus[] = ['completed', 'failed', 'canceled'];

/** Priorité dans la file d'un module : à priorité égale, la plus ancienne passe d'abord. */
export const jobPrioritySchema = z.enum(['low', 'normal', 'high']);
export type JobPriority = z.infer<typeof jobPrioritySchema>;

export const jobProgressSchema = z.object({
  ratio: z.number().min(0).max(1),
  speed: z.number().nonnegative().optional(),
  eta: z.number().nonnegative().optional(),
  bytesDone: z.number().nonnegative().optional(),
  bytesTotal: z.number().nonnegative().optional(),
});
export type JobProgress = z.infer<typeof jobProgressSchema>;

export const jobErrorSchema = z.object({ code: z.string(), message: z.string() });
export type JobError = z.infer<typeof jobErrorSchema>;

export const jobSchema = z.object({
  /** ULID : triable par date de création. */
  id: z.string(),
  module: jobModuleSchema,
  status: jobStatusSchema,
  priority: jobPrioritySchema,
  title: z.string(),
  /** Paramètres propres au module, validés par son schéma. */
  input: z.unknown(),
  output: z
    .object({ path: z.string().optional(), paths: z.array(z.string()).optional() })
    .optional(),
  progress: jobProgressSchema.optional(),
  error: jobErrorSchema.optional(),
  /** « Plus tard » : ne démarre que dans la plage d'heures creuses (§7.8). */
  later: z.boolean().optional(),
  createdAt: z.number(),
  startedAt: z.number().optional(),
  finishedAt: z.number().optional(),
});
export type Job = z.infer<typeof jobSchema>;

/** Lot de progression envoyé au plus toutes les 500 ms (§4.3) : uniquement les tâches modifiées. */
export const jobProgressBatchSchema = z.object({
  updates: z.array(z.object({ jobId: z.string(), progress: jobProgressSchema })),
});
export type JobProgressBatch = z.infer<typeof jobProgressBatchSchema>;

/**
 * Changement de statut (création comprise) : la tâche complète est envoyée, ces événements
 * étant rares comparés à la progression.
 */
export const jobStatusChangeSchema = z.object({ job: jobSchema });
export type JobStatusChange = z.infer<typeof jobStatusChangeSchema>;
