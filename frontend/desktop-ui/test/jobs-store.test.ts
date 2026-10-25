import type { Bridge, Job } from '@app/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useJobsStore } from '../src/stores/jobs';

const job = (id: string, module: Job['module'] = 'test', ratio = 0): Job => ({
  id,
  module,
  status: 'running',
  priority: 'normal',
  title: id,
  input: {},
  createdAt: 0,
  progress: { ratio },
});

/** Pont IPC simulé : `emit` déclenche les événements comme le ferait le backend. */
function fakeBridge(initial: Job[]) {
  const listeners = new Map<string, (payload: unknown) => void>();
  const bridge = {
    invoke: vi.fn(async (channel: string) =>
      channel === 'jobs:list' ? { ok: true, data: initial } : { ok: true, data: undefined },
    ),
    on: vi.fn((event: string, listener: (payload: unknown) => void) => {
      listeners.set(event, listener);
      return () => listeners.delete(event);
    }),
  };
  window.bridge = bridge as unknown as Bridge;
  return { bridge, emit: (event: string, payload: unknown) => listeners.get(event)?.(payload) };
}

beforeEach(() => useJobsStore.setState({ jobs: {} }));

describe('store des tâches', () => {
  it('charge la liste puis suit création, progression par lot et retrait', async () => {
    const { emit } = fakeBridge([job('01A'), job('01B', 'converter')]);
    await useJobsStore.getState().init();
    expect(Object.keys(useJobsStore.getState().jobs)).toEqual(['01A', '01B']);

    const renders = vi.fn();
    const unsubscribe = useJobsStore.subscribe(renders);
    emit('jobs:progress', {
      updates: [
        { jobId: '01A', progress: { ratio: 0.5 } },
        { jobId: '01B', progress: { ratio: 0.25 } },
        { jobId: 'inconnu', progress: { ratio: 1 } },
      ],
    });
    // Un lot = une seule mise à jour du store (§4.3).
    expect(renders).toHaveBeenCalledTimes(1);
    unsubscribe();
    expect(useJobsStore.getState().jobs['01A']?.progress?.ratio).toBe(0.5);
    expect(useJobsStore.getState().jobs.inconnu).toBeUndefined();

    emit('jobs:status', { job: { ...job('01C'), status: 'queued' } });
    expect(useJobsStore.getState().jobs['01C']?.status).toBe('queued');
    emit('jobs:removed', { jobId: '01A' });
    expect(useJobsStore.getState().jobs['01A']).toBeUndefined();
  });

  it('les actions passent par le pont IPC avec l’identifiant de la tâche', async () => {
    const { bridge } = fakeBridge([]);
    await useJobsStore.getState().pause('01A');
    await useJobsStore.getState().retry('01B');
    expect(bridge.invoke).toHaveBeenCalledWith('jobs:pause', { jobId: '01A' });
    expect(bridge.invoke).toHaveBeenCalledWith('jobs:retry', { jobId: '01B' });
  });
});
