import type { Aria2Daemon } from '../aria2/daemon';
import { Aria2RpcError, type Aria2Rpc } from '../aria2/rpc';
import type { Logger } from '../logger';

/** Champs demandés à aria2 (liste minimale, §7.1). */
export const STATUS_KEYS = [
  'gid',
  'status',
  'totalLength',
  'completedLength',
  'downloadSpeed',
  'errorCode',
  'errorMessage',
  'dir',
  'files',
  'bittorrent',
  'followedBy',
] as const;

export interface Aria2Status {
  gid: string;
  status: 'active' | 'waiting' | 'paused' | 'error' | 'complete' | 'removed';
  totalLength: string;
  completedLength: string;
  downloadSpeed: string;
  errorCode?: string;
  errorMessage?: string;
  dir?: string;
  files?: Array<{ index: string; path: string; length: string; selected: string }>;
  bittorrent?: { info?: { name?: string } };
  followedBy?: string[];
}

export type TrackResult =
  | { kind: 'complete'; status: Aria2Status }
  | { kind: 'error'; status: Aria2Status }
  | { kind: 'removed' }
  | { kind: 'aborted' }
  /** aria2 a redémarré : le téléchargement doit être réajouté (il reprendra grâce au `.aria2`). */
  | { kind: 'restart' };

interface Entry {
  generation: number;
  onUpdate: (status: Aria2Status) => void;
  resolve: (result: TrackResult) => void;
}

/**
 * Suivi des téléchargements en cours : un seul aller-retour RPC (`system.multicall`) toutes les
 * 500 ms pour toutes les tâches suivies, et aucun quand rien n'est suivi (§14). Les notifications
 * d'aria2 déclenchent une lecture immédiate.
 */
export class Aria2Tracker {
  private readonly entries = new Map<string, Entry>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private polling = false;
  private subscribed: Aria2Rpc | undefined;

  constructor(
    private readonly daemon: Aria2Daemon,
    private readonly logger?: Logger,
    private readonly intervalMs = 500,
  ) {}

  track(
    gid: string,
    generation: number,
    { onUpdate, signal }: { onUpdate: (status: Aria2Status) => void; signal: AbortSignal },
  ): Promise<TrackResult> {
    return new Promise((resolve) => {
      const finish = (result: TrackResult) => {
        if (!this.entries.has(gid)) return;
        this.entries.delete(gid);
        signal.removeEventListener('abort', onAbort);
        if (this.entries.size === 0) this.stopTimer();
        resolve(result);
      };
      const onAbort = () => finish({ kind: 'aborted' });
      if (signal.aborted) {
        resolve({ kind: 'aborted' });
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      this.entries.set(gid, { generation, onUpdate, resolve: finish });
      this.startTimer();
      void this.poll();
    });
  }

  private startTimer(): void {
    this.timer ??= setInterval(() => void this.poll(), this.intervalMs);
  }

  private stopTimer(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  private subscribe(rpc: Aria2Rpc): void {
    if (this.subscribed === rpc) return;
    this.subscribed = rpc;
    rpc.onNotification((_method, gid) => {
      if (this.entries.has(gid)) void this.poll();
    });
  }

  private async poll(): Promise<void> {
    if (this.polling || this.entries.size === 0) return;
    this.polling = true;
    try {
      const generation = this.daemon.generation;
      // aria2 a redémarré depuis l'ajout : chaque téléchargement concerné doit être réajouté.
      for (const [, entry] of this.entries) {
        if (entry.generation !== generation) entry.resolve({ kind: 'restart' });
      }
      if (this.daemon.state !== 'ready' || this.entries.size === 0) return;
      const rpc = await this.daemon.ready();
      this.subscribe(rpc);
      const gids = [...this.entries.keys()];
      const results = await rpc.multicall<Array<Aria2Status | Aria2RpcError>>(
        gids.map((gid) => ['aria2.tellStatus', gid, STATUS_KEYS]),
      );
      results.forEach((result, position) => {
        const gid = gids[position];
        const entry = gid === undefined ? undefined : this.entries.get(gid);
        if (!entry) return;
        if (result instanceof Aria2RpcError) {
          // Inconnu d'aria2 : retiré de l'extérieur, ou démon redémarré entre-temps.
          entry.resolve(
            entry.generation === this.daemon.generation ? { kind: 'removed' } : { kind: 'restart' },
          );
          return;
        }
        entry.onUpdate(result);
        if (result.status === 'complete') entry.resolve({ kind: 'complete', status: result });
        else if (result.status === 'error') entry.resolve({ kind: 'error', status: result });
        else if (result.status === 'removed') entry.resolve({ kind: 'removed' });
      });
    } catch (error) {
      // Connexion perdue (aria2 planté) : le redémarrage sera détecté au tour suivant.
      this.logger?.debug('Lecture de l’état d’aria2 impossible', {
        reason: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.polling = false;
    }
  }
}
