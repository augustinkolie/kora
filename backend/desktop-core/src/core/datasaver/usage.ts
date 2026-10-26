import { dayKey, type JobProgress } from '@app/shared';
import type { Db } from '../db';

/** Écriture des totaux en base au plus toutes les 5 s (et à l'arrêt). */
const FLUSH_MS = 5000;

/**
 * Compteur de data (§7.8) : octets réellement reçus, par jour local, persistés dans
 * `data_usage`. Les tâches signalent leur progression ; seuls les écarts de `bytesDone` pendant
 * une exécution sont comptés (la partie déjà présente d'un fichier repris ne l'est pas).
 */
export class DataUsage {
  /** Octets pas encore écrits en base, par jour. */
  private readonly pending = new Map<string, number>();
  /** Dernière valeur de `bytesDone` vue pour chaque tâche en cours. */
  private readonly lastBytes = new Map<string, number>();
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly db: Db,
    private readonly onAdd: (bytes: number) => void = () => {},
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Progression d'une tâche réseau : l'écart depuis la valeur précédente est compté. */
  observe(jobId: string, progress: JobProgress): void {
    const done = progress.bytesDone;
    if (done === undefined) return;
    const previous = this.lastBytes.get(jobId);
    this.lastBytes.set(jobId, done);
    // Première valeur d'une exécution : point de départ (fichier partiel déjà présent).
    if (previous !== undefined && done > previous) this.add(done - previous);
  }

  /** Fin d'exécution (pause, fin, échec) : la prochaine exécution repart d'un nouveau point. */
  forget(jobId: string): void {
    this.lastBytes.delete(jobId);
  }

  add(bytes: number): void {
    if (!(bytes > 0)) return;
    const day = dayKey(this.now());
    this.pending.set(day, (this.pending.get(day) ?? 0) + bytes);
    this.timer ??= setTimeout(() => this.flush(), FLUSH_MS);
    this.onAdd(bytes);
  }

  /** Octets d'un jour (« AAAA-MM-JJ ») ou d'un mois (« AAAA-MM »). */
  total(period: string): number {
    const row = this.db
      .prepare('SELECT COALESCE(SUM(bytes), 0) AS bytes FROM data_usage WHERE day LIKE ?')
      .get(`${period}%`) as { bytes: number };
    let total = row.bytes;
    for (const [day, bytes] of this.pending) if (day.startsWith(period)) total += bytes;
    return total;
  }

  /** `days` derniers jours, du plus ancien au plus récent ; jour sans data : 0. */
  history(days: number): { day: string; bytes: number }[] {
    const today = this.now();
    const keys = Array.from({ length: days }, (_, index) => {
      const date = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() - (days - 1 - index),
      );
      return dayKey(date);
    });
    const rows = this.db
      .prepare('SELECT day, bytes FROM data_usage WHERE day >= ?')
      .all(keys[0]) as { day: string; bytes: number }[];
    const stored = new Map(rows.map((row) => [row.day, row.bytes]));
    return keys.map((day) => ({
      day,
      bytes: (stored.get(day) ?? 0) + (this.pending.get(day) ?? 0),
    }));
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.pending.size === 0) return;
    const upsert = this.db.prepare(
      `INSERT INTO data_usage (day, bytes) VALUES (?, ?)
       ON CONFLICT (day) DO UPDATE SET bytes = bytes + excluded.bytes`,
    );
    this.db.transaction(() => {
      for (const [day, bytes] of this.pending) upsert.run(day, Math.round(bytes));
    })();
    this.pending.clear();
  }
}
