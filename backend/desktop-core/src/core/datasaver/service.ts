import {
  BUDGET_ALERT_RATIO,
  dayKey,
  isInOffPeak,
  nextOffPeakChange,
  periodKey,
  type DataSaverState,
  type NetworkState,
  type Settings,
} from '@app/shared';
import type { JobQueue } from '../jobs/queue';
import type { Logger } from '../logger';
import type { SettingsService } from '../settings';
import type { DataUsage } from './usage';

export interface DataSaverServiceOptions {
  usage: DataUsage;
  settings: SettingsService;
  queue: JobQueue;
  /** État courant du réseau (NetworkMonitor). */
  network: () => NetworkState;
  /** Nouvel état à envoyer à l'interface (au plus une fois par seconde). */
  onState: (state: DataSaverState) => void;
  /** Budget à 80 % : notification du système et de l'interface. */
  onAlert: (used: number, bytes: number) => void;
  logger?: Logger;
  now?: () => Date;
}

const HISTORY_DAYS = 30;
const STATE_THROTTLE_MS = 1000;
/** Minuteur des changements d'heure : jamais plus long qu'une heure (changement d'heure légale). */
const MAX_TIMER_MS = 60 * 60 * 1000;

/**
 * Économie de données (§7.8) : budget journalier ou mensuel (alerte à 80 %, suspension des tâches
 * réseau à 100 %, « Continuer quand même »), heures creuses (tâches « Plus tard »), état envoyé
 * à l'interface. Aucune vérification périodique : les calculs suivent la consommation, les
 * réglages et un minuteur réglé sur le prochain changement (minuit, début ou fin des heures creuses).
 */
export class DataSaverService {
  private emitTimer: NodeJS.Timeout | undefined;
  private clockTimer: NodeJS.Timeout | undefined;
  private evaluateTimer: NodeJS.Timeout | undefined;
  private lastEmit = 0;

  constructor(private readonly options: DataSaverServiceOptions) {}

  start(): void {
    this.evaluate();
  }

  stop(): void {
    if (this.emitTimer) clearTimeout(this.emitTimer);
    if (this.clockTimer) clearTimeout(this.clockTimer);
    if (this.evaluateTimer) clearTimeout(this.evaluateTimer);
    this.options.usage.flush();
  }

  /** Après un ajout de data, un changement de réglage ou de réseau. */
  evaluate(): void {
    const settings = this.options.settings.get();
    const now = this.now();
    this.checkBudget(settings, now);
    this.options.queue.setOffPeak(
      settings.offPeakEnabled && isInOffPeak(now, settings.offPeakStart, settings.offPeakEnd),
    );
    this.scheduleClock(settings, now);
    this.emitSoon();
  }

  /**
   * Après un ajout de data. Budget atteint (ou seuil d'alerte franchi) : suspension immédiate,
   * chaque demi-seconde de retard coûtant plusieurs Mo à haut débit. Sinon, réévaluation
   * regroupée (au plus deux fois par seconde).
   */
  onData(): void {
    const settings = this.options.settings.get();
    if (settings.budgetPeriod !== 'none' && this.options.queue.hold() !== 'budget') {
      const used = this.options.usage.total(periodKey(this.now(), settings.budgetPeriod));
      const alertPending = settings.budgetAlerted !== periodKey(this.now(), settings.budgetPeriod);
      if (
        used >= settings.budgetBytes ||
        (alertPending && used >= settings.budgetBytes * BUDGET_ALERT_RATIO)
      ) {
        this.evaluate();
        return;
      }
    }
    this.evaluateSoon();
  }

  /** Réévaluation regroupée (au plus deux fois par seconde). */
  evaluateSoon(): void {
    if (this.evaluateTimer) return;
    this.evaluateTimer = setTimeout(() => {
      this.evaluateTimer = undefined;
      this.evaluate();
    }, 500);
  }

  /** Budget atteint : reprise pour la période en cours seulement. */
  continueAnyway(): DataSaverState {
    const settings = this.options.settings.get();
    if (settings.budgetPeriod !== 'none') {
      this.options.settings.set({ budgetOverride: periodKey(this.now(), settings.budgetPeriod) });
      this.options.logger?.info('Budget dépassé : reprise choisie par l’utilisateur');
    }
    this.evaluate();
    return this.state();
  }

  state(): DataSaverState {
    const settings = this.options.settings.get();
    const now = this.now();
    const usage = this.options.usage;
    const budget = this.budget(settings, now);
    return {
      todayBytes: usage.total(dayKey(now)),
      monthBytes: usage.total(dayKey(now).slice(0, 7)),
      budget,
      hold: this.options.queue.hold(),
      network: this.options.network(),
      offPeakActive:
        settings.offPeakEnabled && isInOffPeak(now, settings.offPeakStart, settings.offPeakEnd),
      history: usage.history(HISTORY_DAYS),
    };
  }

  private budget(settings: Settings, now: Date): DataSaverState['budget'] {
    if (settings.budgetPeriod === 'none') {
      return {
        period: 'none',
        bytes: settings.budgetBytes,
        used: 0,
        reached: false,
        overridden: false,
      };
    }
    const key = periodKey(now, settings.budgetPeriod);
    const used = this.options.usage.total(key);
    return {
      period: settings.budgetPeriod,
      bytes: settings.budgetBytes,
      used,
      reached: used >= settings.budgetBytes,
      overridden: settings.budgetOverride === key,
    };
  }

  private checkBudget(settings: Settings, now: Date): void {
    const budget = this.budget(settings, now);
    this.options.queue.setHold('budget', budget.reached && !budget.overridden);
    if (budget.period === 'none') return;
    const key = periodKey(now, budget.period);
    if (budget.used >= budget.bytes * BUDGET_ALERT_RATIO && settings.budgetAlerted !== key) {
      this.options.settings.set({ budgetAlerted: key });
      this.options.logger?.info('Budget data à 80 %', { used: budget.used, bytes: budget.bytes });
      this.options.onAlert(budget.used, budget.bytes);
    }
  }

  /** Un seul minuteur : prochain minuit (nouvelle période) ou changement d'heures creuses. */
  private scheduleClock(settings: Settings, now: Date): void {
    if (this.clockTimer) clearTimeout(this.clockTimer);
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const change = settings.offPeakEnabled
      ? nextOffPeakChange(now, settings.offPeakStart, settings.offPeakEnd)
      : undefined;
    const next = change && change < midnight ? change : midnight;
    const delay = Math.min(MAX_TIMER_MS, Math.max(1000, next.getTime() - now.getTime() + 500));
    this.clockTimer = setTimeout(() => this.evaluate(), delay);
    this.clockTimer.unref?.();
  }

  private emitSoon(): void {
    if (this.emitTimer) return;
    const wait = Math.max(0, this.lastEmit + STATE_THROTTLE_MS - Date.now());
    this.emitTimer = setTimeout(() => {
      this.emitTimer = undefined;
      this.lastEmit = Date.now();
      this.options.onState(this.state());
    }, wait);
  }

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }
}
