// Intégration du module Découpage : vrais FFmpeg / ffprobe, vraie file des tâches.
import type { Job } from '@app/shared';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BinaryManager } from '../src/core/binaries/manager';
import { openDatabase, type Db } from '../src/core/db';
import type { AppError } from '../src/core/errors';
import { GrantedFiles } from '../src/core/jobs/granted-files';
import { ProcessRunner } from '../src/core/jobs/process-runner';
import { JobQueue } from '../src/core/jobs/queue';
import { JobRepository } from '../src/core/jobs/repository';
import { SettingsService } from '../src/core/settings';
import { MediaRegistry } from '../src/core/trimmer/registry';
import { TrimmerService } from '../src/core/trimmer/service';
import { testMediaPath, testTool } from './helpers/media';

const binaries = Promise.resolve({
  executablePath: (_name: 'ffmpeg', executable?: string) =>
    testTool('ffmpeg', executable ?? 'ffmpeg'),
} as unknown as BinaryManager);

let dir: string;
let db: Db;
let queue: JobQueue;
let grants: GrantedFiles;
let registry: MediaRegistry;
let service: TrimmerService;

const waitFor = async (condition: () => boolean, timeoutMs = 120_000) => {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('délai dépassé');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
};
const finished = (id: string) => ['completed', 'failed', 'canceled'].includes(queue.get(id).status);

function probe(path: string): { duration: number; codecs: string[] } {
  const result = spawnSync(
    testTool('ffmpeg', 'ffprobe'),
    ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name', '-of', 'json', path],
    { encoding: 'utf8' },
  );
  const json = JSON.parse(result.stdout) as {
    format: { duration: string };
    streams: { codec_name: string }[];
  };
  return {
    duration: Number(json.format.duration),
    codecs: json.streams.map((stream) => stream.codec_name).sort(),
  };
}

/** Média de test accordé (comme déposé) ; copié si le test le modifie à côté. */
function source(media: string, copy = true): string {
  const path = copy ? join(dir, media) : testMediaPath(media);
  if (copy) copyFileSync(testMediaPath(media), path);
  grants.grant([path]);
  return path;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'trimmer-test-'));
  db = openDatabase(join(dir, 'data.db'));
  queue = new JobQueue({
    repository: new JobRepository(db),
    onStatus: () => {},
    onProgress: () => {},
    onRemoved: () => {},
  });
  grants = new GrantedFiles();
  registry = new MediaRegistry();
  service = new TrimmerService({
    queue,
    settings: new SettingsService(db),
    runner: new ProcessRunner(),
    binaries,
    grants,
    registry,
    cacheDir: join(dir, 'cache'),
    isModest: () => false,
    system: { notifyCompleted: (_job: Job) => {} },
  });
  queue.register('trimmer', service.executor);
  queue.start({ resumeInterrupted: false });
});

afterEach(async () => {
  queue.shutdown();
  await new Promise((resolve) => setTimeout(resolve, 300));
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('Découpage (intégration FFmpeg)', () => {
  it(
    'ouverture : description et adresse opaque ; fichier non accordé refusé',
    { timeout: 30_000 },
    async () => {
      const path = source('av-short.mp4');
      const media = await service.open(path);
      expect(media.probe).toMatchObject({
        video: { width: 640, height: 360 },
        audio: { codec: 'aac' },
      });
      expect(registry.resolve(media.url)).toBe(path);
      const refused = await service.open(join(dir, 'autre.mp4')).catch((e: unknown) => e);
      expect((refused as AppError).code).toBe('PERMISSION');
    },
  );

  it(
    'miniatures : JPEG en cache, réutilisées à la seconde ouverture',
    { timeout: 60_000 },
    async () => {
      const path = source('av-short.mp4');
      const first = await service.thumbnails(path);
      expect(first.thumbnails.map((thumb) => thumb.time)).toEqual([0.5, 1.5, 2.5, 3.5, 4.5, 5.5]);
      for (const thumb of first.thumbnails) {
        const file = registry.resolve(thumb.url) ?? '';
        expect(statSync(file).size).toBeGreaterThan(500);
      }
      const started = Date.now();
      const second = await service.thumbnails(path);
      expect(second.thumbnails.map((thumb) => thumb.url)).toEqual(
        first.thumbnails.map((t) => t.url),
      );
      expect(Date.now() - started).toBeLessThan(1500);
    },
  );

  it(
    'miniatures d’une vidéo d’1 h : 40 images sans décoder tout le fichier',
    { timeout: 120_000 },
    async () => {
      const started = Date.now();
      const { thumbnails } = await service.thumbnails(source('hour.mp4', false));
      expect(thumbnails).toHaveLength(40);
      expect(thumbnails.at(-1)?.time).toBe(3555);
      expect(Date.now() - started).toBeLessThan(60_000);
    },
  );

  it(
    'forme d’onde d’un MP3 de 10 min : 2 000 pics, enveloppe fidèle',
    { timeout: 60_000 },
    async () => {
      const path = source('ten-min.mp3', false);
      const started = Date.now();
      const { peaks } = await service.waveform(path);
      const elapsed = Date.now() - started;
      expect(peaks).toHaveLength(2000);
      expect(Math.max(...peaks)).toBe(1);
      // Volume en |sin(2πt/120)| : silence à 0, 60, 120 s…, maximum à 30, 90 s…
      expect(peaks[0]).toBeLessThan(0.1);
      expect(peaks[Math.round((30 / 600) * 2000)]).toBeGreaterThan(0.95);
      expect(peaks[Math.round((60 / 600) * 2000)]).toBeLessThan(0.1);
      expect(elapsed).toBeLessThan(15_000);
      // En cache : instantané.
      const again = Date.now();
      expect((await service.waveform(path)).peaks).toEqual(peaks);
      expect(Date.now() - again).toBeLessThan(1500);
    },
  );

  it(
    'critère : 30 s au milieu d’une vidéo d’1 h en mode rapide, en moins de 5 s',
    { timeout: 60_000 },
    async () => {
      const path = source('hour.mp4', false);
      const { jobId } = await service.add({
        source: path,
        start: 1800,
        end: 1830,
        mode: 'fast',
        dir,
      });
      await waitFor(() => finished(jobId));
      const job = queue.get(jobId);
      expect(job.error).toBeUndefined();
      expect((job.finishedAt ?? 0) - (job.startedAt ?? 0)).toBeLessThan(5000);
      expect(job.output?.path).toBe(join(dir, 'hour (extrait 30m00s).mp4'));
      const result = probe(job.output?.path ?? '');
      // Coupe sur l'image clé (une toutes les 5 s) : 30 à 35 s.
      expect(result.duration).toBeGreaterThanOrEqual(29.5);
      expect(result.duration).toBeLessThan(35.5);
      expect(result.codecs).toEqual(['aac', 'h264']);
    },
  );

  it('mode précis : à l’image près, réencodé en MP4', { timeout: 60_000 }, async () => {
    const path = source('av-short.mp4');
    const { jobId } = await service.add({
      source: path,
      start: 1.5,
      end: 3.5,
      mode: 'precise',
      dir: null,
    });
    await waitFor(() => finished(jobId));
    const job = queue.get(jobId);
    expect(job.error).toBeUndefined();
    const result = probe(job.output?.path ?? '');
    expect(result.duration).toBeGreaterThan(1.9);
    expect(result.duration).toBeLessThan(2.15);
    expect(result.codecs).toEqual(['aac', 'h264']);
  });

  it('audio : MP3 précis reste en MP3', { timeout: 60_000 }, async () => {
    const path = source('ten-min.mp3');
    const { jobId } = await service.add({
      source: path,
      start: 100,
      end: 110,
      mode: 'precise',
      dir: null,
    });
    await waitFor(() => finished(jobId));
    const job = queue.get(jobId);
    expect(job.output?.path).toBe(join(dir, 'ten-min (extrait 01m40s).mp3'));
    const result = probe(job.output?.path ?? '');
    expect(result.codecs).toEqual(['mp3']);
    expect(result.duration).toBeCloseTo(10, 0);
  });

  it('extrait hors du fichier : échec expliqué, aucun fichier', { timeout: 30_000 }, async () => {
    const path = source('av-short.mp4');
    const { jobId } = await service.add({
      source: path,
      start: 10,
      end: 20,
      mode: 'fast',
      dir: null,
    });
    await waitFor(() => finished(jobId));
    expect(queue.get(jobId).error).toEqual({
      code: 'RANGE',
      message: 'Le début de l’extrait dépasse la fin du fichier.',
    });
    expect(existsSync(join(dir, 'av-short (extrait 00m10s).mp4'))).toBe(false);
  });
});
