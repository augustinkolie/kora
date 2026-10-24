import {
  ipcEvents,
  type IpcEventName,
  type IpcEventPayload,
  type JobProgress,
  type JobProgressBatch,
} from '@app/shared';
import type { Logger } from '../core/logger';

export type EventSender = <E extends IpcEventName>(event: E, payload: IpcEventPayload<E>) => void;

/**
 * Émission d'un événement immédiat (changement d'état, réglages…), validé par le contrat.
 * La progression des tâches passe par `ProgressBatcher`, jamais par ici.
 */
export function createEventEmitter(send: EventSender, logger?: Logger): EventSender {
  return (event, payload) => {
    const parsed = ipcEvents[event].safeParse(payload);
    if (!parsed.success) {
      logger?.error(`Événement ${event} non conforme au contrat`, parsed.error.issues);
      return;
    }
    send(event, payload);
  };
}

/** Rythme d'envoi des lots de progression (§4.3, §8). */
export type BatchMode = 'normal' | 'modest' | 'background';

export const BATCH_INTERVALS: Record<BatchMode, number> = {
  normal: 500,
  modest: 1000,
  background: 3000,
};

/**
 * Accumule les mises à jour de progression et envoie un seul lot par intervalle,
 * contenant uniquement la dernière valeur de chaque tâche modifiée.
 * Aucun minuteur ne tourne quand rien n'est en attente (CPU ≈ 0 % au repos, §14).
 */
export class ProgressBatcher {
  private pending = new Map<string, JobProgress>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private mode: BatchMode = 'normal';

  constructor(private readonly flush: (batch: JobProgressBatch) => void) {}

  push(jobId: string, progress: JobProgress): void {
    this.pending.set(jobId, progress);
    this.timer ??= setTimeout(() => this.send(), BATCH_INTERVALS[this.mode]);
  }

  setMode(mode: BatchMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    // Le prochain lot suit le nouveau rythme.
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.send(), BATCH_INTERVALS[mode]);
    }
  }

  getMode(): BatchMode {
    return this.mode;
  }

  /** Retire une tâche terminée ou annulée du lot en attente. */
  forget(jobId: string): void {
    this.pending.delete(jobId);
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pending.clear();
  }

  private send(): void {
    this.timer = undefined;
    if (this.pending.size === 0) return;
    const updates = [...this.pending].map(([jobId, progress]) => ({ jobId, progress }));
    this.pending = new Map();
    this.flush({ updates });
  }
}

/** Choisit le rythme selon l'état de la fenêtre et le mode PC modeste. */
export function batchModeFor(state: { visible: boolean; modest: boolean }): BatchMode {
  if (!state.visible) return 'background';
  return state.modest ? 'modest' : 'normal';
}
