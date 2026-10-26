import type { Job, JobModule, JobPriority, JobStatus } from '@app/shared';
import type { Db } from '../db';

const PRIORITY_VALUE: Record<JobPriority, number> = { low: -1, normal: 0, high: 1 };
const PRIORITY_NAME = new Map<number, JobPriority>([
  [-1, 'low'],
  [0, 'normal'],
  [1, 'high'],
]);

interface JobRow {
  id: string;
  module: string;
  status: string;
  priority: number;
  title: string;
  input: string;
  output: string | null;
  progress: string | null;
  error: string | null;
  later: number;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
}

function parseJson<T>(value: string | null): T | undefined {
  return value === null ? undefined : (JSON.parse(value) as T);
}

function toJob(row: JobRow): Job {
  const job: Job = {
    id: row.id,
    module: row.module as JobModule,
    status: row.status as JobStatus,
    priority: PRIORITY_NAME.get(row.priority) ?? 'normal',
    title: row.title,
    input: JSON.parse(row.input) as unknown,
    createdAt: row.created_at,
  };
  const output = parseJson<Job['output']>(row.output);
  const progress = parseJson<Job['progress']>(row.progress);
  const error = parseJson<Job['error']>(row.error);
  if (output) job.output = output;
  if (progress) job.progress = progress;
  if (error) job.error = error;
  if (row.started_at !== null) job.startedAt = row.started_at;
  if (row.finished_at !== null) job.finishedAt = row.finished_at;
  if (row.later === 1) job.later = true;
  return job;
}

const json = (value: unknown) => (value === undefined ? null : JSON.stringify(value));

/**
 * Persistance des tâches dans SQLite (§6). Chaque écriture est une transaction courte :
 * une coupure de courant ne perd au pire que la dernière mise à jour de progression.
 */
export class JobRepository {
  constructor(private readonly db: Db) {}

  insert(job: Job): void {
    this.insertMany([job]);
  }

  /** Insertion groupée dans une seule transaction (ajout de centaines de liens). */
  insertMany(jobs: readonly Job[]): void {
    const statement = this.db.prepare(
      `INSERT INTO jobs (id, module, status, priority, title, input, output, progress, error,
                           later, created_at, started_at, finished_at, updated_at)
         VALUES (@id, @module, @status, @priority, @title, @input, @output, @progress, @error,
                 @later, @createdAt, @startedAt, @finishedAt, @updatedAt)`,
    );
    this.db.transaction(() => {
      for (const job of jobs) statement.run(this.params(job));
    })();
  }

  /** Enregistre l'état complet de la tâche (statut, progression, résultat, erreur, dates). */
  save(job: Job): void {
    this.db
      .prepare(
        `UPDATE jobs SET status = @status, priority = @priority, title = @title, output = @output,
                progress = @progress, error = @error, later = @later, started_at = @startedAt,
                finished_at = @finishedAt, interrupted = 0, updated_at = @updatedAt
         WHERE id = @id`,
      )
      .run(this.params(job));
  }

  /** Mise à jour de la seule progression (écrite au plus toutes les 5 s, §6). */
  saveProgress(id: string, progress: Job['progress']): void {
    this.db
      .prepare('UPDATE jobs SET progress = ?, updated_at = ? WHERE id = ?')
      .run(json(progress), Date.now(), id);
  }

  get(id: string): Job | undefined {
    const row = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as JobRow | undefined;
    return row ? toJob(row) : undefined;
  }

  list(module?: JobModule): Job[] {
    const rows = (
      module
        ? this.db.prepare('SELECT * FROM jobs WHERE module = ? ORDER BY created_at, id').all(module)
        : this.db.prepare('SELECT * FROM jobs ORDER BY created_at, id').all()
    ) as JobRow[];
    return rows.map(toJob);
  }

  /**
   * Prochaines tâches en attente d'un module : priorité décroissante, puis la plus ancienne. Les
   * tâches « Plus tard » ne sont proposées que dans la plage d'heures creuses (`allowLater`).
   */
  nextQueued(module: JobModule, limit: number, allowLater = true): Job[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM jobs WHERE status = 'queued' AND module = ? AND (later = 0 OR ? = 1)
         ORDER BY priority DESC, created_at, id LIMIT ?`,
      )
      .all(module, allowLater ? 1 : 0, limit) as JobRow[];
    return rows.map(toJob);
  }

  /** Tâches de ces modules en cours ou en attente (sans les « Plus tard » hors heures creuses). */
  countActive(modules: readonly JobModule[]): number {
    if (modules.length === 0) return 0;
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS count FROM jobs
         WHERE module IN (${modules.map(() => '?').join(', ')}) AND status IN ('running', 'queued')`,
      )
      .get(...modules) as { count: number };
    return row.count;
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM jobs WHERE id = ?').run(id);
  }

  /**
   * Au démarrage : les tâches restées « en cours » (arrêt brutal, coupure de courant) passent
   * en pause et sont marquées comme interrompues. Renvoie leurs identifiants.
   */
  markInterrupted(): string[] {
    return this.db.transaction(() => {
      const ids = (
        this.db.prepare("SELECT id FROM jobs WHERE status = 'running'").all() as Array<{
          id: string;
        }>
      ).map((row) => row.id);
      this.db
        .prepare(
          "UPDATE jobs SET status = 'paused', interrupted = 1, updated_at = ? WHERE status = 'running'",
        )
        .run(Date.now());
      return ids;
    })();
  }

  /** Tâches interrompues par un arrêt brutal et toujours en pause. */
  interruptedIds(): string[] {
    return (
      this.db
        .prepare(
          "SELECT id FROM jobs WHERE interrupted = 1 AND status = 'paused' ORDER BY created_at",
        )
        .all() as Array<{ id: string }>
    ).map((row) => row.id);
  }

  private params(job: Job) {
    return {
      id: job.id,
      module: job.module,
      status: job.status,
      priority: PRIORITY_VALUE[job.priority],
      title: job.title,
      input: JSON.stringify(job.input ?? null),
      output: json(job.output),
      progress: json(job.progress),
      error: json(job.error),
      later: job.later ? 1 : 0,
      createdAt: job.createdAt,
      startedAt: job.startedAt ?? null,
      finishedAt: job.finishedAt ?? null,
      updatedAt: Date.now(),
    };
  }
}

export { PRIORITY_VALUE };
