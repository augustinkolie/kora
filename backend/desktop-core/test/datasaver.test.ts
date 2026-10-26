// Économie de données : compteur, budget, heures creuses, détection réseau.
import type { DataSaverState, JobProgress } from '@app/shared';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NetworkMonitor } from '../src/core/datasaver/network';
import { DataSaverService } from '../src/core/datasaver/service';
import { DataUsage } from '../src/core/datasaver/usage';
import { openDatabase, type Db } from '../src/core/db';
import { JobQueue, type JobExecutor } from '../src/core/jobs/queue';
import { JobRepository } from '../src/core/jobs/repository';
import { SettingsService } from '../src/core/settings';

const MB = 1024 * 1024;
let dir: string;
let db: Db;
let now: Date;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'datasaver-test-'));
  db = openDatabase(join(dir, 'data.db'));
  now = new Date(2026, 9, 26, 14, 0);
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const progress = (bytesDone: number): JobProgress => ({ ratio: 0, bytesDone });

describe('DataUsage', () => {
  it('écarts de progression comptés, partie déjà présente ignorée, par jour', () => {
    const usage = new DataUsage(
      db,
      () => {},
      () => now,
    );
    usage.observe('a', progress(40 * MB)); // reprise : 40 Mo déjà sur le disque
    usage.observe('a', progress(45 * MB));
    usage.observe('a', progress(50 * MB));
    usage.forget('a');
    usage.observe('a', progress(50 * MB)); // nouvelle exécution : nouveau point de départ
    usage.observe('a', progress(52 * MB));
    usage.add(MB); // installation d'un outil
    expect(usage.total('2026-10-26')).toBe(13 * MB);
    usage.flush();
    now = new Date(2026, 9, 27, 9, 0);
    usage.add(3 * MB);
    usage.flush();
    expect(usage.total('2026-10-27')).toBe(3 * MB);
    expect(usage.total('2026-10')).toBe(16 * MB);
    const history = usage.history(30);
    expect(history).toHaveLength(30);
    expect(history.at(-1)).toEqual({ day: '2026-10-27', bytes: 3 * MB });
    expect(history.at(-2)).toEqual({ day: '2026-10-26', bytes: 13 * MB });
    expect(history[0]?.day).toBe('2026-09-28');
  });
});

describe('DataSaverService', () => {
  function setup() {
    const settings = new SettingsService(db);
    const queue = new JobQueue({
      repository: new JobRepository(db),
      onStatus: () => {},
      onProgress: () => {},
      onRemoved: () => {},
    });
    const executor: JobExecutor = {
      concurrency: () => 1,
      network: true,
      run: (_job, ctx) =>
        new Promise((resolve) => ctx.signal.addEventListener('abort', () => resolve(undefined))),
    };
    queue.register('downloads', executor);
    const usage = new DataUsage(
      db,
      () => {},
      () => now,
    );
    const alerts: number[] = [];
    const states: DataSaverState[] = [];
    const saver = new DataSaverService({
      usage,
      settings,
      queue,
      network: () => 'online',
      onState: (state) => states.push(state),
      onAlert: (used) => alerts.push(used),
      now: () => now,
    });
    return { settings, queue, usage, saver, alerts, states };
  }

  it('budget journalier de 50 Mo : alerte à 80 % (une fois), suspension à 100 %', () => {
    const { settings, queue, usage, saver, alerts } = setup();
    settings.set({ budgetPeriod: 'day', budgetBytes: 50 * MB });
    usage.add(39 * MB);
    saver.evaluate();
    expect(alerts).toEqual([]);
    usage.add(2 * MB);
    saver.evaluate();
    saver.evaluate();
    expect(alerts).toEqual([41 * MB]);
    expect(queue.hold()).toBeNull();
    usage.add(9 * MB);
    saver.evaluate();
    expect(queue.hold()).toBe('budget');
    expect(saver.state().budget).toMatchObject({ used: 50 * MB, reached: true, overridden: false });
    saver.stop();
    queue.shutdown();
  });

  it('« Continuer quand même » pour la journée ; nouvelle journée : nouveau budget', () => {
    const { settings, queue, usage, saver } = setup();
    settings.set({ budgetPeriod: 'day', budgetBytes: 50 * MB });
    usage.add(60 * MB);
    saver.evaluate();
    expect(queue.hold()).toBe('budget');
    expect(saver.continueAnyway().budget.overridden).toBe(true);
    expect(queue.hold()).toBeNull();
    // Le lendemain : budget remis à zéro, la reprise de la veille ne compte plus.
    now = new Date(2026, 9, 27, 8, 0);
    saver.evaluate();
    expect(saver.state().budget).toMatchObject({ used: 0, reached: false, overridden: false });
    usage.add(51 * MB);
    saver.evaluate();
    expect(queue.hold()).toBe('budget');
    saver.stop();
    queue.shutdown();
  });

  it('budget mensuel ; aucun budget : jamais de suspension', () => {
    const { settings, queue, usage, saver } = setup();
    usage.add(10_000 * MB);
    saver.evaluate();
    expect(queue.hold()).toBeNull();
    settings.set({ budgetPeriod: 'month', budgetBytes: 5000 * MB });
    saver.evaluate();
    expect(queue.hold()).toBe('budget');
    saver.stop();
    queue.shutdown();
  });

  it('seuil franchi : suspension immédiate, sans attendre la réévaluation regroupée', () => {
    const { settings, queue, usage, saver } = setup();
    settings.set({ budgetPeriod: 'day', budgetBytes: 50 * MB });
    usage.add(49 * MB);
    saver.onData();
    expect(queue.hold()).toBeNull();
    usage.add(2 * MB);
    saver.onData();
    expect(queue.hold()).toBe('budget');
    saver.stop();
    queue.shutdown();
  });

  it('heures creuses : plage active selon l’heure', () => {
    const { settings, saver, queue } = setup();
    settings.set({ offPeakEnabled: true, offPeakStart: '13:00', offPeakEnd: '15:00' });
    saver.evaluate();
    expect(saver.state().offPeakActive).toBe(true);
    now = new Date(2026, 9, 26, 15, 30);
    saver.evaluate();
    expect(saver.state().offPeakActive).toBe(false);
    saver.stop();
    queue.shutdown();
  });
});

describe('NetworkMonitor', () => {
  it('hors ligne après deux échecs, instable quand échecs et réussites alternent, puis en ligne', async () => {
    let answers: boolean[] = [true, false, false];
    const states: string[] = [];
    const monitor = new NetworkMonitor({
      probe: async () => answers.shift() ?? true,
      onChange: (state) => states.push(state),
      intervalMs: 20,
      degradedIntervalMs: 20,
      confirmMs: 5,
    });
    monitor.start();
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(states[0]).toBe('offline');
    answers = [true];
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(states).toContain('unstable');
    answers = [true, true, true, true, true, true, true, true];
    await new Promise((resolve) => setTimeout(resolve, 300));
    monitor.stop();
    expect(states.at(-1)).toBe('online');
  });

  it('un échec isolé suivi d’une réussite à la confirmation : jamais hors ligne', async () => {
    const answers = [false, true];
    const states: string[] = [];
    const monitor = new NetworkMonitor({
      probe: async () => answers.shift() ?? true,
      onChange: (state) => states.push(state),
      intervalMs: 1000,
      confirmMs: 5,
    });
    monitor.start();
    await new Promise((resolve) => setTimeout(resolve, 50));
    monitor.stop();
    expect(states).not.toContain('offline');
  });
});
