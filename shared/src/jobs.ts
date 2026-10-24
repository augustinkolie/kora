import { z } from 'zod';

export const jobModuleSchema = z.enum([
  'downloads',
  'media',
  'converter',
  'trimmer',
  'transcription',
  'files',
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

export const jobProgressSchema = z.object({
  ratio: z.number().min(0).max(1),
  speed: z.number().nonnegative().optional(),
  eta: z.number().nonnegative().optional(),
  bytesDone: z.number().nonnegative().optional(),
  bytesTotal: z.number().nonnegative().optional(),
});
export type JobProgress = z.infer<typeof jobProgressSchema>;

export const jobErrorSchema = z.object({ code: z.string(), message: z.string() });

export const jobSchema = z.object({
  id: z.string(),
  module: jobModuleSchema,
  status: jobStatusSchema,
  title: z.string(),
  input: z.unknown(),
  output: z
    .object({ path: z.string().optional(), paths: z.array(z.string()).optional() })
    .optional(),
  progress: jobProgressSchema.optional(),
  error: jobErrorSchema.optional(),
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

export const jobStatusChangeSchema = z.object({
  jobId: z.string(),
  status: jobStatusSchema,
  error: jobErrorSchema.optional(),
});
export type JobStatusChange = z.infer<typeof jobStatusChangeSchema>;
