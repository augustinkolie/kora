import { z } from 'zod';
import { budgetPeriods } from './datasaver-values.ts';

export * from './datasaver-values.ts';

export const budgetPeriodSchema = z.enum(budgetPeriods);
export const networkStateSchema = z.enum(['online', 'unstable', 'offline']);
export const networkHoldSchema = z.enum(['budget', 'offline']);

/** État de l'économie de données (page dédiée, barre d'état, événement `datasaver:usage`). */
export const dataSaverStateSchema = z.object({
  todayBytes: z.number().nonnegative(),
  monthBytes: z.number().nonnegative(),
  budget: z.object({
    period: budgetPeriodSchema,
    bytes: z.number().nonnegative(),
    /** Consommé sur la période du budget. */
    used: z.number().nonnegative(),
    reached: z.boolean(),
    /** « Continuer quand même » choisi pour la période en cours. */
    overridden: z.boolean(),
  }),
  /** Suspension globale des tâches réseau, s'il y en a une. */
  hold: networkHoldSchema.nullable(),
  network: networkStateSchema,
  /** Plage d'heures creuses active en ce moment. */
  offPeakActive: z.boolean(),
  /** 30 derniers jours, du plus ancien au plus récent (jour sans data : 0). */
  history: z.array(z.object({ day: z.string(), bytes: z.number().nonnegative() })),
});
export type DataSaverState = z.infer<typeof dataSaverStateSchema>;
