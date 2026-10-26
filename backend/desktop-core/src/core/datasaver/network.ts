import type { NetworkState } from '@app/shared';

/** Une vérification : vrai si le réseau répond (DNS + `HEAD`, 5 s au plus). */
export type NetworkProbe = () => Promise<boolean>;

export interface NetworkMonitorOptions {
  probe: NetworkProbe;
  onChange: (state: NetworkState) => void;
  /** §7.9 : toutes les 30 s ; plus souvent quand le réseau est instable ou absent. */
  intervalMs?: number;
  degradedIntervalMs?: number;
  /** Délai avant de confirmer un échec. */
  confirmMs?: number;
}

/** Vérifications récentes gardées pour reconnaître un réseau instable. */
const WINDOW = 5;

/**
 * Détection réseau (§7.9) : `offline` après deux échecs consécutifs (le second, 2 s après le
 * premier), `unstable` quand des échecs alternent avec des réussites, sinon `online`. Une seule
 * vérification à la fois, aucune quand l'application s'arrête.
 */
export class NetworkMonitor {
  private current: NetworkState = 'online';
  private readonly recent: boolean[] = [];
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;

  constructor(private readonly options: NetworkMonitorOptions) {}

  get state(): NetworkState {
    return this.current;
  }

  start(): void {
    this.stopped = false;
    void this.check();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  /** Vérification immédiate (ex. au retour de veille). */
  checkNow(): void {
    if (this.timer) clearTimeout(this.timer);
    void this.check();
  }

  private async check(): Promise<void> {
    let ok = await this.safeProbe();
    if (!ok && !this.stopped) {
      // Confirmation : une requête perdue ne fait pas passer hors ligne.
      await new Promise((resolve) => setTimeout(resolve, this.options.confirmMs ?? 2000));
      if (this.stopped) return;
      ok = await this.safeProbe();
      if (!ok) this.remember(false);
    }
    if (this.stopped) return;
    this.remember(ok);
    this.update(this.classify(ok));
    const delay =
      this.current === 'online'
        ? (this.options.intervalMs ?? 30_000)
        : (this.options.degradedIntervalMs ?? 10_000);
    this.timer = setTimeout(() => void this.check(), delay);
    this.timer.unref?.();
  }

  private async safeProbe(): Promise<boolean> {
    try {
      return await this.options.probe();
    } catch {
      return false;
    }
  }

  private remember(ok: boolean): void {
    this.recent.push(ok);
    if (this.recent.length > WINDOW) this.recent.shift();
  }

  private classify(ok: boolean): NetworkState {
    if (!ok) return 'offline';
    // Réussite, mais des échecs parmi les dernières vérifications : réseau instable.
    return this.recent.slice(0, -1).some((value) => !value) ? 'unstable' : 'online';
  }

  private update(state: NetworkState): void {
    if (state === this.current) return;
    this.current = state;
    this.options.onChange(state);
  }
}
