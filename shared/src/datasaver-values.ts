/**
 * Économie de données (§7.8), sans dépendance : importable par le frontend sans embarquer zod.
 * Les schémas sont dans datasaver.ts.
 */

export const budgetPeriods = ['none', 'day', 'month'] as const;
export type BudgetPeriod = (typeof budgetPeriods)[number];

const MB = 1024 * 1024;
/** Montants proposés pour le budget (forfaits courants). */
export const budgetPresets = [
  50 * MB,
  100 * MB,
  250 * MB,
  500 * MB,
  1024 * MB,
  2048 * MB,
  5120 * MB,
  10240 * MB,
] as const;

/** Seuil d'alerte du budget (§7.8 : 80 %). */
export const BUDGET_ALERT_RATIO = 0.8;

/** Modules dont les tâches consomment de la data (suspensions, « Plus tard »). */
export const networkModules = ['downloads', 'media'] as const;

export type NetworkState = 'online' | 'unstable' | 'offline';

/** Raison d'une suspension globale des tâches réseau. */
export type NetworkHold = 'budget' | 'offline';

const pad = (value: number) => String(value).padStart(2, '0');

/** Jour local « AAAA-MM-JJ ». */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Période du budget à une date : « AAAA-MM-JJ » (jour) ou « AAAA-MM » (mois). */
export function periodKey(date: Date, period: Exclude<BudgetPeriod, 'none'>): string {
  return period === 'day' ? dayKey(date) : dayKey(date).slice(0, 7);
}

/** « HH:MM » → minutes depuis minuit, `undefined` si invalide. */
export function parseClock(value: string): number | undefined {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
}

/** Heures proposées pour les heures creuses (toutes les 30 min). */
export const clockOptions = Array.from(
  { length: 48 },
  (_, index) => `${pad(Math.floor(index / 2))}:${index % 2 ? '30' : '00'}`,
);

/**
 * La date tombe-t-elle dans la plage d'heures creuses ? La plage peut passer minuit
 * (« 23:00 – 06:00 ») ; début = fin : plage vide.
 */
export function isInOffPeak(date: Date, start: string, end: string): boolean {
  const from = parseClock(start);
  const to = parseClock(end);
  if (from === undefined || to === undefined || from === to) return false;
  const now = date.getHours() * 60 + date.getMinutes();
  return from < to ? now >= from && now < to : now >= from || now < to;
}

/** Prochain début ou fin de la plage après `date` (pour programmer un seul minuteur). */
export function nextOffPeakChange(date: Date, start: string, end: string): Date | undefined {
  const from = parseClock(start);
  const to = parseClock(end);
  if (from === undefined || to === undefined || from === to) return undefined;
  let best: Date | undefined;
  for (const minutes of [from, to]) {
    const candidate = new Date(date);
    candidate.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    if (candidate <= date) candidate.setDate(candidate.getDate() + 1);
    if (!best || candidate < best) best = candidate;
  }
  return best;
}
