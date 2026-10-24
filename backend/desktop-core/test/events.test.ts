import type { JobProgressBatch } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { batchModeFor, createEventEmitter, ProgressBatcher } from '../src/ipc/events';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('ProgressBatcher', () => {
  it('envoie un seul lot toutes les 500 ms avec la dernière valeur de chaque tâche', () => {
    const batches: JobProgressBatch[] = [];
    const batcher = new ProgressBatcher((batch) => batches.push(batch));
    for (let i = 1; i <= 100; i += 1) batcher.push('a', { ratio: i / 100 });
    batcher.push('b', { ratio: 0.5 });

    vi.advanceTimersByTime(499);
    expect(batches).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(batches).toEqual([
      {
        updates: [
          { jobId: 'a', progress: { ratio: 1 } },
          { jobId: 'b', progress: { ratio: 0.5 } },
        ],
      },
    ]);
  });

  it('ne garde aucun minuteur actif quand rien n’est en attente', () => {
    const batcher = new ProgressBatcher(() => {});
    expect(vi.getTimerCount()).toBe(0);
    batcher.push('a', { ratio: 0.1 });
    vi.advanceTimersByTime(500);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('respecte les rythmes PC modeste (1 s) et fenêtre cachée (3 s)', () => {
    const flush = vi.fn();
    const batcher = new ProgressBatcher(flush);
    batcher.setMode('modest');
    batcher.push('a', { ratio: 0.1 });
    vi.advanceTimersByTime(999);
    expect(flush).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(flush).toHaveBeenCalledTimes(1);

    batcher.setMode('background');
    batcher.push('a', { ratio: 0.2 });
    vi.advanceTimersByTime(2999);
    expect(flush).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(flush).toHaveBeenCalledTimes(2);
  });

  it('applique le nouveau rythme au lot déjà en attente', () => {
    const flush = vi.fn();
    const batcher = new ProgressBatcher(flush);
    batcher.push('a', { ratio: 0.1 });
    batcher.setMode('background');
    vi.advanceTimersByTime(500);
    expect(flush).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2500);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it('forget retire une tâche du lot, dispose annule tout', () => {
    const flush = vi.fn();
    const batcher = new ProgressBatcher(flush);
    batcher.push('a', { ratio: 0.1 });
    batcher.forget('a');
    vi.advanceTimersByTime(500);
    expect(flush).not.toHaveBeenCalled();

    batcher.push('b', { ratio: 0.1 });
    batcher.dispose();
    vi.advanceTimersByTime(5000);
    expect(flush).not.toHaveBeenCalled();
  });
});

describe('batchModeFor', () => {
  it('fenêtre cachée > PC modeste > normal', () => {
    expect(batchModeFor({ visible: false, modest: false })).toBe('background');
    expect(batchModeFor({ visible: false, modest: true })).toBe('background');
    expect(batchModeFor({ visible: true, modest: true })).toBe('modest');
    expect(batchModeFor({ visible: true, modest: false })).toBe('normal');
  });
});

describe('createEventEmitter', () => {
  it('n’envoie que les événements conformes au contrat', () => {
    const send = vi.fn();
    const emit = createEventEmitter(send);
    emit('window:state', { maximized: true });
    emit('window:state', { maximized: 'oui' } as unknown as { maximized: boolean });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('window:state', { maximized: true });
  });
});
