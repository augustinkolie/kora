import { ipcEvents, type Job, type JobProgress } from '@app/shared';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type Db } from '../src/core/db';
import { JobFailure, JobQueue, type JobContext, type JobExecutor } from '../src/core/jobs/queue';
import { JobRepository } from '../src/core/jobs/repository';

let dir: string;
let db: Db;
let repository: JobRepository;
let statuses: Array<[string, Job['status']]>;
let progressEvents: Array<[string, JobProgress]>;
let removed: string[];
/** Événements `jobs:status` qui ne passeraient pas la validation du contrat (donc jamais reçus). */
let invalidEvents: unknown[];

/** Exécuteur pilotable : chaque tâche attend qu'on la termine (ou qu'on l'interrompe). */
function controllableExecutor(concurrency = 1) {
  const pending = new Map<string, { ctx: JobContext; finish: (fail?: string) => void }>();
  const started: string[] = [];
  const executor: JobExecutor = {
    concurrency: () => concurrency,
    run: (job, ctx) =>
      new Promise((resolve, reject) => {
        started.push(job.id);
        const finish = (fail?: string) =>
          fail ? reject(new JobFailure('BOOM', fail)) : resolve(undefined);
        pending.set(job.id, { ctx, finish });
        ctx.signal.addEventListener('abort', () => resolve(undefined));
      }),
  };
  return { executor, pending, started };
}

function makeQueue(persistMs = 5000) {
  return new JobQueue({
    repository,
    onStatus: (job) => {
      statuses.push([job.id, job.status]);
      const parsed = ipcEvents['jobs:status'].safeParse({ job });
      if (!parsed.success) invalidEvents.push({ status: job.status, issues: parsed.error.issues });
    },
    onProgress: (id, progress) => progressEvents.push([id, progress]),
    onRemoved: (id) => removed.push(id),
    progressPersistMs: persistMs,
  });
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'jobs-test-'));
  db = openDatabase(join(dir, 'test.db'));
  repository = new JobRepository(db);
  statuses = [];
  progressEvents = [];
  removed = [];
  invalidEvents = [];
});

afterEach(() => {
  // Un événement invalide serait jeté par l'émetteur : l'interface ne verrait pas le statut.
  expect(invalidEvents).toEqual([]);
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('JobRepository', () => {
  it('enregistre et relit une tâche complète', () => {
    const job: Job = {
      id: '01TEST',
      module: 'converter',
      status: 'failed',
      priority: 'high',
      title: 'video.mp4',
      input: { format: 'mp3' },
      output: { path: 'C:\\out.mp3' },
      progress: { ratio: 0.5, speed: 10 },
      error: { code: 'X', message: 'y' },
      createdAt: 1,
      startedAt: 2,
      finishedAt: 3,
    };
    repository.insert(job);
    expect(repository.get('01TEST')).toEqual(job);
    expect(repository.list('downloads')).toEqual([]);
  });
});

describe('JobQueue', () => {
  it('crée la tâche en attente, la démarre, la termine à 100 %', async () => {
    const queue = makeQueue();
    const { executor, pending } = controllableExecutor();
    queue.register('test', executor);
    const job = queue.enqueue({ module: 'test', title: 'a', input: {} });
    expect(job.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    await tick();
    expect(queue.get(job.id).status).toBe('running');
    pending.get(job.id)!.finish();
    await tick();
    const done = queue.get(job.id);
    expect(done.status).toBe('completed');
    expect(done.progress?.ratio).toBe(1);
    expect(done.finishedAt).toBeDefined();
    expect(statuses.map(([, s]) => s)).toEqual(['queued', 'running', 'completed']);
  });

  it('respecte la concurrence par module', async () => {
    const queue = makeQueue();
    const { executor, pending, started } = controllableExecutor(2);
    queue.register('test', executor);
    const jobs = [1, 2, 3].map((n) => queue.enqueue({ module: 'test', title: `${n}`, input: {} }));
    await tick();
    expect(started).toEqual([jobs[0]!.id, jobs[1]!.id]);
    expect(queue.get(jobs[2]!.id).status).toBe('queued');
    pending.get(jobs[0]!.id)!.finish();
    await tick();
    expect(started).toEqual(jobs.map((j) => j.id));
  });

  it('priorité haute avant normale, puis la plus ancienne', async () => {
    const queue = makeQueue();
    const { executor, pending, started } = controllableExecutor(1);
    const blocker = queue.enqueue({ module: 'test', title: 'bloque', input: {} });
    const low = queue.enqueue({ module: 'test', title: 'basse', input: {}, priority: 'low' });
    const normal = queue.enqueue({ module: 'test', title: 'normale', input: {} });
    const high = queue.enqueue({ module: 'test', title: 'haute', input: {}, priority: 'high' });
    queue.register('test', executor);
    await tick();
    expect(started).toEqual([high.id]);
    for (const expected of [blocker, normal, low]) {
      pending.get(started.at(-1)!)!.finish();
      await tick();
      expect(started.at(-1)).toBe(expected.id);
    }
  });

  it('pause d’une tâche en cours : progression conservée, puis reprise', async () => {
    const queue = makeQueue();
    const { executor, pending, started } = controllableExecutor();
    queue.register('test', executor);
    const job = queue.enqueue({ module: 'test', title: 'a', input: {} });
    await tick();
    pending.get(job.id)!.ctx.reportProgress({ ratio: 0.42 });
    queue.pause(job.id);
    await tick();
    expect(queue.get(job.id)).toMatchObject({ status: 'paused', progress: { ratio: 0.42 } });
    expect(repository.get(job.id)?.progress?.ratio).toBe(0.42);

    queue.resume(job.id);
    await tick();
    expect(started).toEqual([job.id, job.id]);
    expect(queue.get(job.id).status).toBe('running');
  });

  it('pause d’une tâche en attente, annulation d’une tâche en cours', async () => {
    const queue = makeQueue();
    const { executor } = controllableExecutor(1);
    queue.register('test', executor);
    const running = queue.enqueue({ module: 'test', title: 'a', input: {} });
    const waiting = queue.enqueue({ module: 'test', title: 'b', input: {} });
    await tick();
    queue.pause(waiting.id);
    expect(queue.get(waiting.id).status).toBe('paused');
    queue.cancel(running.id);
    await tick();
    expect(queue.get(running.id).status).toBe('canceled');
    // La tâche en pause ne démarre pas d'elle-même.
    expect(queue.get(waiting.id).status).toBe('paused');
  });

  it('échec expliqué, relance, puis retrait de la liste', async () => {
    const queue = makeQueue();
    const { executor, pending, started } = controllableExecutor();
    queue.register('test', executor);
    const job = queue.enqueue({ module: 'test', title: 'a', input: {} });
    await tick();
    pending.get(job.id)!.finish('Fichier illisible.');
    await tick();
    expect(queue.get(job.id)).toMatchObject({
      status: 'failed',
      error: { code: 'BOOM', message: 'Fichier illisible.' },
    });
    queue.retry(job.id);
    await tick();
    expect(started).toHaveLength(2);
    expect(queue.get(job.id).error).toBeUndefined();
    queue.cancel(job.id);
    await tick();
    queue.remove(job.id);
    expect(removed).toEqual([job.id]);
    expect(queue.list()).toEqual([]);
  });

  it('refuse les actions incohérentes avec un message clair', async () => {
    const queue = makeQueue();
    const { executor, pending } = controllableExecutor();
    queue.register('test', executor);
    const job = queue.enqueue({ module: 'test', title: 'a', input: {} });
    expect(() => queue.remove(job.id)).toThrow(/Annulez la tâche/);
    await tick();
    pending.get(job.id)!.finish();
    await tick();
    expect(() => queue.pause(job.id)).toThrow('Impossible de mettre en pause une tâche terminée.');
    expect(() => queue.get('inconnu')).toThrow(/n’existe plus/);
  });

  it('progression : envoyée à chaque fois, écrite en base au plus toutes les 5 s', async () => {
    const queue = makeQueue(5000);
    const { executor, pending } = controllableExecutor();
    queue.register('test', executor);
    const job = queue.enqueue({ module: 'test', title: 'a', input: {} });
    await tick();
    const { ctx } = pending.get(job.id)!;
    ctx.reportProgress({ ratio: 0.1 });
    ctx.reportProgress({ ratio: 0.2 });
    expect(progressEvents.map(([, p]) => p.ratio)).toEqual([0.1, 0.2]);
    expect(repository.get(job.id)?.progress?.ratio).toBe(0.1);
    expect(queue.get(job.id).progress?.ratio).toBe(0.2);
  });

  it('les tâches d’un module sans exécuteur restent en attente', async () => {
    const queue = makeQueue();
    const job = queue.enqueue({ module: 'converter', title: 'a', input: {} });
    await tick();
    expect(queue.get(job.id).status).toBe('queued');
  });
});

describe('JobQueue — arrêt brutal et redémarrage', () => {
  async function crashWhileRunning() {
    const first = makeQueue(0);
    const { executor, pending } = controllableExecutor();
    first.register('test', executor);
    const job = first.enqueue({ module: 'test', title: 'a', input: {} });
    await tick();
    pending.get(job.id)!.ctx.reportProgress({ ratio: 0.37 });
    // Arrêt brutal : rien d'autre n'est écrit, la base garde « running ».
    return job;
  }

  it('option désactivée : la tâche est retrouvée en pause, avec sa progression', async () => {
    const job = await crashWhileRunning();
    const second = makeQueue();
    second.register('test', controllableExecutor().executor);
    second.start({ resumeInterrupted: false });
    await tick();
    expect(second.get(job.id)).toMatchObject({ status: 'paused', progress: { ratio: 0.37 } });
  });

  it('option activée : la tâche reprend seule à partir de sa progression', async () => {
    const job = await crashWhileRunning();
    const second = makeQueue();
    const { executor, started } = controllableExecutor();
    second.register('test', executor);
    second.start({ resumeInterrupted: true });
    await tick();
    expect(started).toEqual([job.id]);
    expect(second.get(job.id)).toMatchObject({ status: 'running', progress: { ratio: 0.37 } });
  });

  it('une tâche mise en pause par l’utilisateur ne reprend pas seule', async () => {
    const first = makeQueue();
    const { executor } = controllableExecutor();
    first.register('test', executor);
    const job = first.enqueue({ module: 'test', title: 'a', input: {} });
    await tick();
    first.pause(job.id);
    await tick();
    const second = makeQueue();
    const next = controllableExecutor();
    second.register('test', next.executor);
    second.start({ resumeInterrupted: true });
    await tick();
    expect(next.started).toEqual([]);
    expect(second.get(job.id).status).toBe('paused');
  });

  it('arrêt propre de l’application : traité comme une interruption au prochain démarrage', async () => {
    const first = makeQueue();
    const { executor } = controllableExecutor();
    first.register('test', executor);
    const job = first.enqueue({ module: 'test', title: 'a', input: {} });
    await tick();
    first.shutdown();
    await tick();
    expect(repository.get(job.id)?.status).toBe('running');
    const second = makeQueue();
    second.start({ resumeInterrupted: false });
    expect(second.get(job.id).status).toBe('paused');
  });
});

describe('économie de données : suspensions et « Plus tard »', () => {
  function networkExecutor(concurrency = 2) {
    const control = controllableExecutor(concurrency);
    control.executor.network = true;
    return control;
  }

  it('suspension : tâches réseau remises en attente, rien ne démarre, reprise à la levée', async () => {
    const queue = makeQueue();
    const { executor, started } = networkExecutor();
    const local = controllableExecutor();
    queue.register('downloads', executor);
    queue.register('converter', local.executor);
    const a = queue.enqueue({ module: 'downloads', title: 'a', input: {} });
    const b = queue.enqueue({ module: 'converter', title: 'b', input: {} });
    await tick();
    expect(queue.get(a.id).status).toBe('running');

    queue.setHold('budget', true);
    await tick();
    expect(queue.get(a.id).status).toBe('queued');
    expect(queue.hold()).toBe('budget');
    // Les tâches locales (conversion) ne sont pas concernées.
    expect(queue.get(b.id).status).toBe('running');
    queue.enqueue({ module: 'downloads', title: 'c', input: {} });
    await tick();
    expect(started).toHaveLength(1);

    queue.setHold('offline', true);
    queue.setHold('budget', false);
    await tick();
    expect(queue.hold()).toBe('offline');
    expect(started).toHaveLength(1);
    queue.setHold('offline', false);
    await tick();
    expect(queue.get(a.id).status).toBe('running');
    expect(started).toHaveLength(3);
    queue.shutdown();
  });

  it('« Plus tard » : attend les heures creuses, s’arrête à leur fin', async () => {
    const queue = makeQueue();
    const { executor, started } = networkExecutor();
    queue.register('downloads', executor);
    const job = queue.enqueue({ module: 'downloads', title: 'nuit', input: {} });
    await tick();
    queue.setLater(job.id, true);
    await tick();
    expect(queue.get(job.id)).toMatchObject({ status: 'queued', later: true });
    expect(queue.hasNetworkWork()).toBe(true);

    queue.setOffPeak(true);
    await tick();
    expect(queue.get(job.id).status).toBe('running');
    queue.setOffPeak(false);
    await tick();
    expect(queue.get(job.id).status).toBe('queued');
    expect(started).toHaveLength(2);

    // « Maintenant » : démarre tout de suite, hors heures creuses.
    queue.setLater(job.id, false);
    await tick();
    expect(queue.get(job.id).status).toBe('running');
    expect(queue.get(job.id).later).toBeUndefined();
    queue.shutdown();
  });

  it('« Plus tard » refusé pour une tâche locale', () => {
    const queue = makeQueue();
    const local = controllableExecutor();
    queue.register('converter', local.executor);
    const job = queue.enqueue({ module: 'converter', title: 'x', input: {} });
    expect(() => queue.setLater(job.id, true)).toThrow('Seuls les téléchargements');
    queue.shutdown();
  });
});
