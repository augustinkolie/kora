import type { IpcInput, Job, JobModule } from '@app/shared';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { hasBridge, invoke, subscribe } from '../api/bridge';

interface JobsState {
  jobs: Record<string, Job>;
  /** Charge les tâches puis suit leurs changements (`jobs:status`, `jobs:progress`, `jobs:removed`). */
  init: () => Promise<void>;
  pause: (jobId: string) => Promise<void>;
  resume: (jobId: string) => Promise<void>;
  cancel: (jobId: string) => Promise<void>;
  retry: (jobId: string) => Promise<void>;
  remove: (jobId: string) => Promise<void>;
  /** Tâche factice de développement (refusée par l'application empaquetée). */
  createTestJob: (options: IpcInput<'dev:create-test-job'>) => Promise<Job>;
}

let unsubscribers: Array<() => void> = [];

/** Délai de regroupement des changements de statut : réactif à l’œil, sans recalcul à chaque image. */
export const STATUS_FLUSH_MS = 100;

export const useJobsStore = create<JobsState>((set) => {
  /**
   * Changements de statut et retraits en attente : appliqués ensemble, en une seule mise à jour,
   * pour qu'un ajout de 500 liens ne provoque pas 500 rendus de la liste (§14).
   */
  let pending = new Map<string, Job | null>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    timer = undefined;
    const changes = pending;
    pending = new Map();
    set((state) => {
      const jobs = { ...state.jobs };
      const removed = new Set<string>();
      for (const [id, job] of changes) {
        if (job) jobs[id] = job;
        else removed.add(id);
      }
      return {
        jobs:
          removed.size === 0
            ? jobs
            : Object.fromEntries(Object.entries(jobs).filter(([id]) => !removed.has(id))),
      };
    });
  };
  const queueChange = (id: string, job: Job | null) => {
    pending.set(id, job);
    timer ??= setTimeout(flush, STATUS_FLUSH_MS);
  };

  return {
    jobs: {},

    async init() {
      if (!hasBridge()) return;
      for (const off of unsubscribers) off();
      // Abonnements d'abord : aucun changement ne peut être manqué pendant le chargement.
      unsubscribers = [
        subscribe('jobs:status', ({ job }) => queueChange(job.id, job)),
        // Un lot de progression (§4.3) est appliqué en une seule mise à jour du store.
        subscribe('jobs:progress', ({ updates }) => {
          // Tâche encore en attente d'application : sa progression la suit.
          for (const { jobId, progress } of updates) {
            const waiting = pending.get(jobId);
            if (waiting) pending.set(jobId, { ...waiting, progress });
          }
          set((state) => {
            const jobs = { ...state.jobs };
            for (const { jobId, progress } of updates) {
              const job = jobs[jobId];
              if (job) jobs[jobId] = { ...job, progress };
            }
            return { jobs };
          });
        }),
        subscribe('jobs:removed', ({ jobId }) => queueChange(jobId, null)),
      ];
      const list = await invoke('jobs:list');
      set((state) => ({
        jobs: { ...Object.fromEntries(list.map((job) => [job.id, job])), ...state.jobs },
      }));
    },

    pause: (jobId) => invoke('jobs:pause', { jobId }),
    resume: (jobId) => invoke('jobs:resume', { jobId }),
    cancel: (jobId) => invoke('jobs:cancel', { jobId }),
    retry: (jobId) => invoke('jobs:retry', { jobId }),
    remove: (jobId) => invoke('jobs:remove', { jobId }),
    createTestJob: (options) => invoke('dev:create-test-job', options),
  };
});

/** Tâches d'un module, dans l'ordre de création (identifiants ULID). */
export function useModuleJobs(module: JobModule): Job[] {
  return useJobsStore(
    useShallow((state) =>
      Object.values(state.jobs)
        .filter((job) => job.module === module)
        .sort((a, b) => (a.id < b.id ? -1 : 1)),
    ),
  );
}
