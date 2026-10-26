import {
  finishedJobStatuses,
  type Job,
  type JobModule,
  type JobPriority,
  type JobProgress,
  type NetworkHold,
} from '@app/shared';
import { AppError } from '../errors';
import type { Logger } from '../logger';
import { ulid } from '../ulid';
import type { JobRepository } from './repository';

export interface JobContext {
  /** Interrompu à la pause, à l'annulation ou à l'arrêt de l'application. */
  signal: AbortSignal;
  reportProgress: (progress: JobProgress) => void;
  /** Renomme la tâche (ex. nom de fichier connu une fois le téléchargement lancé). */
  setTitle: (title: string) => void;
  /** Enregistre le résultat avant la fin (ex. chemin du fichier, pour reprendre le même). */
  setOutput: (output: NonNullable<Job['output']>) => void;
}

/** Exécution des tâches d'un module (enregistrée par le module dans sa phase). */
export interface JobExecutor {
  /** Nombre maximal de tâches simultanées, relu à chaque planification (§6, §8, §10). */
  concurrency: () => number;
  /**
   * Tâches qui consomment de la data (§7.8) : suspendues par le budget ou l'absence de réseau,
   * « Plus tard » possible.
   */
  network?: boolean;
  /**
   * Exécute (ou reprend, d'après `job.progress`) la tâche. Doit se terminer rapidement quand
   * `signal` est interrompu. Lève `JobFailure` pour un échec expliqué à l'utilisateur.
   */
  run: (job: Job, context: JobContext) => Promise<Job['output'] | undefined>;
}

/** Échec d'une tâche, avec un code et un message affichables. */
export class JobFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'JobFailure';
  }
}

/** `hold` : suspension (budget, réseau, fin des heures creuses), la tâche repasse en attente. */
type StopReason = 'pause' | 'cancel' | 'shutdown' | 'hold';

interface RunningJob {
  module: JobModule;
  controller: AbortController;
  reason?: StopReason;
}

export interface JobQueueOptions {
  repository: JobRepository;
  /** Création ou changement de statut (événement `jobs:status`). */
  onStatus: (job: Job) => void;
  /** Progression (envoyée par lots au frontend, §4.3). */
  onProgress: (jobId: string, progress: JobProgress) => void;
  onRemoved: (jobId: string) => void;
  logger?: Logger;
  /** Intervalle d'enregistrement de la progression en base (§6 : 5 s). */
  progressPersistMs?: number;
}

export interface EnqueueOptions {
  module: JobModule;
  title: string;
  input: unknown;
  priority?: JobPriority;
}

const STATUS_LABEL: Record<Job['status'], string> = {
  queued: 'en attente',
  running: 'en cours',
  paused: 'en pause',
  completed: 'terminée',
  failed: 'en échec',
  canceled: 'annulée',
};

/**
 * File unique des tâches longues (§6) : persistance à chaque changement de statut,
 * concurrence bornée par module, priorités, pause / reprise / annulation, reprise après un
 * arrêt brutal.
 */
export class JobQueue {
  private readonly executors = new Map<JobModule, JobExecutor>();
  private readonly running = new Map<string, RunningJob>();
  /** Progression la plus récente des tâches en cours (la base est mise à jour toutes les 5 s). */
  private readonly liveProgress = new Map<string, JobProgress>();
  private readonly lastPersist = new Map<string, number>();
  /** Suspensions globales des tâches réseau en cours (budget atteint, hors ligne). */
  private readonly holds = new Set<NetworkHold>();
  /** Plage d'heures creuses active : les tâches « Plus tard » peuvent démarrer. */
  private offPeak = false;
  private stopped = false;

  constructor(private readonly options: JobQueueOptions) {}

  register(module: JobModule, executor: JobExecutor): void {
    this.executors.set(module, executor);
    this.schedule();
  }

  /**
   * Démarrage : les tâches restées « en cours » passent en pause (§6) ; elles reprennent
   * seules si l'option « Reprendre les tâches non terminées » est active.
   */
  start({ resumeInterrupted }: { resumeInterrupted: boolean }): void {
    const interrupted = this.options.repository.markInterrupted();
    if (interrupted.length > 0) {
      this.options.logger?.info(`${interrupted.length} tâche(s) interrompue(s) retrouvée(s)`, {
        resume: resumeInterrupted,
      });
    }
    if (resumeInterrupted) {
      for (const id of this.options.repository.interruptedIds()) this.setQueued(id);
    }
    this.schedule();
  }

  enqueue(options: EnqueueOptions): Job {
    const [job] = this.enqueueMany([options]);
    if (!job) throw new Error('Tâche non créée');
    return job;
  }

  /** Ajout groupé (jusqu'à 500 liens) : une seule transaction, une seule planification. */
  enqueueMany(list: readonly EnqueueOptions[]): Job[] {
    const now = Date.now();
    const jobs = list.map(({ module, title, input, priority = 'normal' }): Job => ({
      id: ulid(),
      module,
      status: 'queued',
      priority,
      title,
      input,
      createdAt: now,
    }));
    this.options.repository.insertMany(jobs);
    for (const job of jobs) this.options.onStatus(job);
    this.schedule();
    return jobs;
  }

  list(module?: JobModule): Job[] {
    return this.options.repository.list(module).map((job) => this.withLiveProgress(job));
  }

  get(id: string): Job {
    const job = this.options.repository.get(id);
    if (!job) throw new AppError('NOT_FOUND', 'Cette tâche n’existe plus.');
    return this.withLiveProgress(job);
  }

  pause(id: string): void {
    const job = this.get(id);
    if (job.status === 'running') this.stop(id, 'pause');
    else if (job.status === 'queued') this.update(job, { status: 'paused' });
    else if (job.status !== 'paused') this.refuse(job, 'mettre en pause');
  }

  resume(id: string): void {
    const job = this.get(id);
    if (job.status === 'paused') {
      this.setQueued(id);
      this.schedule();
    } else if (job.status !== 'queued' && job.status !== 'running') {
      this.refuse(job, 'reprendre');
    }
  }

  /** Relance une tâche en échec ou annulée ; l'exécuteur repart de sa progression enregistrée. */
  retry(id: string): void {
    const job = this.get(id);
    if (job.status !== 'failed' && job.status !== 'canceled') this.refuse(job, 'relancer');
    const { error: _error, finishedAt: _finishedAt, ...rest } = job;
    this.save({ ...rest, status: 'queued' });
    this.schedule();
  }

  cancel(id: string): void {
    const job = this.get(id);
    if (job.status === 'running') this.stop(id, 'cancel');
    else if (job.status === 'queued' || job.status === 'paused') {
      this.update(job, { status: 'canceled', finishedAt: Date.now() });
    } else if (job.status !== 'canceled') this.refuse(job, 'annuler');
  }

  /**
   * « Plus tard » (§7.8) : la tâche réseau ne démarre que dans la plage d'heures creuses ; en
   * cours hors de la plage, elle s'arrête et repasse en attente (fichier partiel conservé).
   */
  setLater(id: string, later: boolean): void {
    const job = this.get(id);
    if (!this.executors.get(job.module)?.network) {
      throw new AppError(
        'VALIDATION',
        'Seuls les téléchargements peuvent attendre les heures creuses.',
      );
    }
    if (finishedJobStatuses.includes(job.status)) this.refuse(job, 'programmer');
    if (Boolean(job.later) === later) return;
    this.update(job, later ? { later: true } : { later: false });
    if (later && job.status === 'running' && !this.offPeak) this.stop(id, 'hold');
    this.schedule();
  }

  /**
   * Suspension globale des tâches réseau (§7.8, §7.9) : les tâches en cours repassent en attente,
   * aucune ne démarre tant qu'une suspension est active ; tout reprend seul à sa levée.
   */
  setHold(reason: NetworkHold, active: boolean): void {
    if (active === this.holds.has(reason)) return;
    if (active) {
      this.holds.add(reason);
      this.options.logger?.info(`Tâches réseau suspendues (${reason})`);
      for (const [id, entry] of this.running) {
        if (this.executors.get(entry.module)?.network) this.stop(id, 'hold');
      }
    } else {
      this.holds.delete(reason);
      this.options.logger?.info(`Suspension levée (${reason})`);
      this.schedule();
    }
  }

  /** Des tâches réseau sont en cours ou en attente (la sonde réseau n'interroge que dans ce cas). */
  hasNetworkWork(): boolean {
    const modules = [...this.executors].filter(([, executor]) => executor.network).map(([m]) => m);
    return this.options.repository.countActive(modules) > 0;
  }

  /** Suspension active, la plus importante d'abord (budget, puis réseau). */
  hold(): NetworkHold | null {
    if (this.holds.has('budget')) return 'budget';
    return this.holds.has('offline') ? 'offline' : null;
  }

  /** Début ou fin de la plage d'heures creuses : démarre ou arrête les tâches « Plus tard ». */
  setOffPeak(active: boolean): void {
    if (active === this.offPeak) return;
    this.offPeak = active;
    if (!active) {
      for (const [id] of this.running) {
        if (this.options.repository.get(id)?.later) this.stop(id, 'hold');
      }
    }
    this.schedule();
  }

  remove(id: string): void {
    const job = this.get(id);
    if (!finishedJobStatuses.includes(job.status)) {
      throw new AppError('VALIDATION', 'Annulez la tâche avant de la retirer de la liste.');
    }
    this.options.repository.delete(id);
    this.options.onRemoved(id);
  }

  /**
   * Arrêt de l'application : les tâches en cours sont interrompues sans changer leur statut
   * en base ; elles seront retrouvées comme interrompues au prochain démarrage.
   */
  shutdown(): void {
    this.stopped = true;
    for (const id of this.running.keys()) this.stop(id, 'shutdown');
  }

  /**
   * Démarre les tâches en attente dans la limite de chaque module. Seuls les modules ayant
   * des places libres sont interrogés, dans l'ordre priorité puis ancienneté (index SQL) :
   * le coût ne dépend pas du nombre total de tâches (1 000+ en file, §14).
   */
  private schedule(): void {
    if (this.stopped) return;
    const used = new Map<JobModule, number>();
    for (const entry of this.running.values()) {
      used.set(entry.module, (used.get(entry.module) ?? 0) + 1);
    }
    for (const [module, executor] of this.executors) {
      if (executor.network && this.holds.size > 0) continue;
      const free = Math.max(1, executor.concurrency()) - (used.get(module) ?? 0);
      if (free <= 0) continue;
      for (const job of this.options.repository.nextQueued(module, free, this.offPeak)) {
        void this.execute(job, executor);
      }
    }
  }

  private async execute(queued: Job, executor: JobExecutor): Promise<void> {
    const entry: RunningJob = { module: queued.module, controller: new AbortController() };
    this.running.set(queued.id, entry);
    let job = this.update(queued, { status: 'running', startedAt: queued.startedAt ?? Date.now() });
    if (job.progress) this.liveProgress.set(job.id, job.progress);

    const context: JobContext = {
      signal: entry.controller.signal,
      reportProgress: (progress) => this.reportProgress(job.id, progress),
      setTitle: (title) => {
        if (this.running.has(job.id) && title !== this.get(job.id).title) {
          job = this.update(this.get(job.id), { title });
        }
      },
      setOutput: (output) => {
        if (this.running.has(job.id)) job = this.update(this.get(job.id), { output });
      },
    };

    try {
      const output = await executor.run(job, context);
      job = this.withLiveProgress(this.get(job.id));
      if (entry.reason) {
        this.afterStop(job, entry.reason);
      } else {
        this.update(job, {
          status: 'completed',
          progress: { ...(job.progress ?? {}), ratio: 1 },
          finishedAt: Date.now(),
          ...(output ? { output } : {}),
        });
      }
    } catch (error) {
      job = this.withLiveProgress(this.get(job.id));
      if (entry.reason) {
        this.afterStop(job, entry.reason);
      } else {
        const failure =
          error instanceof JobFailure || error instanceof AppError
            ? { code: error.code, message: error.message }
            : {
                code: 'INTERNAL',
                message: 'Une erreur inattendue est survenue. Consultez les journaux.',
              };
        // Échec expliqué (JobFailure) : prévu, simple avertissement ; sinon, erreur à analyser.
        const log =
          error instanceof JobFailure ? this.options.logger?.warn : this.options.logger?.error;
        log?.(`Tâche ${job.id} (${job.module}) en échec`, error);
        this.update(job, { status: 'failed', error: failure, finishedAt: Date.now() });
      }
    } finally {
      this.running.delete(job.id);
      this.liveProgress.delete(job.id);
      this.lastPersist.delete(job.id);
      this.schedule();
    }
  }

  private afterStop(job: Job, reason: StopReason): void {
    if (reason === 'pause') this.update(job, { status: 'paused' });
    else if (reason === 'hold') this.update(job, { status: 'queued' });
    else if (reason === 'cancel') this.update(job, { status: 'canceled', finishedAt: Date.now() });
    else this.options.repository.saveProgress(job.id, job.progress);
  }

  private stop(id: string, reason: StopReason): void {
    const entry = this.running.get(id);
    if (!entry || entry.reason) return;
    entry.reason = reason;
    entry.controller.abort();
  }

  private reportProgress(id: string, progress: JobProgress): void {
    if (!this.running.has(id)) return;
    this.liveProgress.set(id, progress);
    this.options.onProgress(id, progress);
    const now = Date.now();
    const interval = this.options.progressPersistMs ?? 5000;
    if (now - (this.lastPersist.get(id) ?? 0) >= interval) {
      this.lastPersist.set(id, now);
      this.options.repository.saveProgress(id, progress);
    }
  }

  private setQueued(id: string): void {
    const job = this.options.repository.get(id);
    if (job) this.update(job, { status: 'queued' });
  }

  private update(job: Job, changes: Partial<Job>): Job {
    const next = { ...this.withLiveProgress(job), ...changes };
    this.save(next);
    return next;
  }

  private save(job: Job): void {
    this.options.repository.save(job);
    this.options.onStatus(job);
  }

  private withLiveProgress(job: Job): Job {
    const progress = this.liveProgress.get(job.id);
    return progress ? { ...job, progress } : job;
  }

  private refuse(job: Job, action: string): never {
    throw new AppError(
      'VALIDATION',
      `Impossible de ${action} une tâche ${STATUS_LABEL[job.status]}.`,
    );
  }
}
