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

export const useJobsStore = create<JobsState>((set) => ({
  jobs: {},

  async init() {
    if (!hasBridge()) return;
    for (const off of unsubscribers) off();
    // Abonnements d'abord : aucun changement ne peut être manqué pendant le chargement.
    unsubscribers = [
      subscribe('jobs:status', ({ job }) =>
        set((state) => ({ jobs: { ...state.jobs, [job.id]: job } })),
      ),
      // Un lot de progression (§4.3) est appliqué en une seule mise à jour du store.
      subscribe('jobs:progress', ({ updates }) =>
        set((state) => {
          const jobs = { ...state.jobs };
          for (const { jobId, progress } of updates) {
            const job = jobs[jobId];
            if (job) jobs[jobId] = { ...job, progress };
          }
          return { jobs };
        }),
      ),
      subscribe('jobs:removed', ({ jobId }) =>
        set((state) => {
          const { [jobId]: _removed, ...jobs } = state.jobs;
          return { jobs };
        }),
      ),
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
}));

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
