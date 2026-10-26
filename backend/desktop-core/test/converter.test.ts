// Intégration du module Conversion : vrais FFmpeg / ffprobe, vraie file des tâches.
import { conversionFormats, type ConversionFormat, type Job } from '@app/shared';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BinaryManager } from '../src/core/binaries/manager';
import { ConverterService } from '../src/core/converter/service';
import { openDatabase, type Db } from '../src/core/db';
import { AppError } from '../src/core/errors';
import { GrantedFiles } from '../src/core/jobs/granted-files';
import { ProcessRunner } from '../src/core/jobs/process-runner';
import { JobQueue } from '../src/core/jobs/queue';
import { JobRepository } from '../src/core/jobs/repository';
import { SettingsService } from '../src/core/settings';
import { testMediaPath, testTool } from './helpers/media';

const binaries = Promise.resolve({
  executablePath: (_name: 'ffmpeg', executable?: string) =>
    testTool('ffmpeg', executable ?? 'ffmpeg'),
} as unknown as BinaryManager);

let dir: string;
let db: Db;
let queue: JobQueue;
let grants: GrantedFiles;
let service: ConverterService;
let notified: string[];

const waitFor = async (condition: () => boolean, timeoutMs = 120_000) => {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('délai dépassé');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};
const statusOf = (id: string) => queue.get(id).status;
const finished = (id: string) => ['completed', 'failed', 'canceled'].includes(statusOf(id));

/** Codecs et définition lus par le vrai ffprobe. */
function streams(path: string): string[] {
  const result = spawnSync(
    testTool('ffmpeg', 'ffprobe'),
    ['-v', 'error', '-show_entries', 'stream=codec_name,height', '-of', 'csv=p=0', path],
    { encoding: 'utf8' },
  );
  return result.stdout.split(/\r?\n/).filter(Boolean).sort();
}

/** Copie un média de test dans le dossier du test et l'accorde (comme un dépôt). */
function source(media: string, name: string): string {
  const path = join(dir, name);
  copyFileSync(testMediaPath(media), path);
  grants.grant([path]);
  return path;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'converter-test-'));
  db = openDatabase(join(dir, 'data.db'));
  queue = new JobQueue({
    repository: new JobRepository(db),
    onStatus: () => {},
    onProgress: () => {},
    onRemoved: () => {},
  });
  grants = new GrantedFiles();
  notified = [];
  service = new ConverterService({
    queue,
    settings: new SettingsService(db),
    runner: new ProcessRunner(),
    binaries,
    grants,
    isModest: () => false,
    system: {
      notifyCompleted: (job: Job) => notified.push(job.title),
    },
  });
  queue.register('converter', service.executor);
  queue.start({ resumeInterrupted: false });
});

afterEach(async () => {
  queue.shutdown();
  await new Promise((resolve) => setTimeout(resolve, 300));
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('Conversion (intégration FFmpeg)', () => {
  it(
    'ffprobe : durée, vidéo et audio ; fichier illisible signalé ; fichier non accordé refusé',
    { timeout: 30_000 },
    async () => {
      const video = source('av-short.mp4', 'clip.mp4');
      const text = join(dir, 'notes.mp4');
      writeFileSync(text, 'pas une vidéo');
      grants.grant([text]);
      const [probe, broken] = await service.inspect([video, text]);
      expect(probe).toMatchObject({
        name: 'clip.mp4',
        video: { codec: 'h264', width: 640, height: 360 },
        audio: { codec: 'aac' },
      });
      expect(probe?.duration).toBeCloseTo(6, 0);
      expect(broken?.error).toBe('Ce fichier n’est pas un média lisible.');
      const refused = await service.inspect([join(dir, 'autre.mp4')]).catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(AppError);
      expect((refused as AppError).code).toBe('PERMISSION');
    },
  );

  it(
    'les 8 formats : fichiers produits et vérifiés par ffprobe',
    { timeout: 180_000 },
    async () => {
      const expected: Record<ConversionFormat, string[]> = {
        mp4: ['aac', 'h264,360'],
        mkv: ['aac', 'h264,360'],
        webm: ['opus', 'vp9,360'],
        mp3: ['mp3'],
        m4a: ['aac'],
        wav: ['pcm_s16le'],
        ogg: ['vorbis'],
        flac: ['flac'],
      };
      const ids: Record<string, string> = {};
      for (const format of conversionFormats) {
        const path = source('av-short.mp4', `clip-${format}.mov`);
        const { jobIds } = await service.add({
          paths: [path],
          format,
          quality: 'light',
          dir: null,
        });
        ids[format] = jobIds[0] as string;
      }
      await waitFor(() => Object.values(ids).every(finished), 170_000);
      for (const format of conversionFormats) {
        const job = queue.get(ids[format] as string);
        expect(job.error, format).toBeUndefined();
        expect(job.output?.path, format).toBe(join(dir, `clip-${format}.${format}`));
        expect(streams(job.output?.path ?? ''), format).toEqual(expected[format]);
      }
      // Aucun fichier temporaire restant.
      expect(existsSync(join(dir, 'clip-mp4.mp4.part'))).toBe(false);
    },
  );

  it(
    'qualité « Légère » : 720p ramené à 480p, dans le dossier choisi, sans écraser',
    { timeout: 120_000 },
    async () => {
      const path = source('long720.mp4', 'video.mp4');
      const out = join(dir, 'sortie');
      mkdirSync(out);
      writeFileSync(join(out, 'video.mp4'), 'déjà là');
      const { jobIds } = await service.add({
        paths: [path],
        format: 'mp4',
        quality: 'light',
        dir: out,
      });
      const id = jobIds[0] as string;
      await waitFor(() => finished(id));
      const job = queue.get(id);
      expect(job.output?.path).toBe(join(out, 'video (1).mp4'));
      expect(streams(job.output?.path ?? '')).toEqual(['h264,480']);
      expect(job.progress).toMatchObject({ ratio: 1 });
      expect(notified).toEqual(['video.mp4 → MP4']);
    },
  );

  it(
    'critère : 5 vidéos en MP3 en lot, une annulée en cours, une relancée après échec',
    { timeout: 240_000 },
    async () => {
      const paths = [
        source('av-short.mp4', 'v1.mp4'),
        source('av-long.mp4', 'v2-longue.mp4'),
        source('av-short.mp4', 'v3.mp4'),
        source('av-short.mp4', 'v4.mp4'),
        source('av-short.mp4', 'v5.mp4'),
      ];
      // v5 déplacée avant sa conversion : échec expliqué.
      const moved = join(dir, 'ailleurs.mp4');
      renameSync(paths[4] as string, moved);
      const { jobIds } = await service.add({ paths, format: 'mp3', quality: 'medium', dir: null });
      expect(jobIds).toHaveLength(5);
      const [first, long, third, fourth, fifth] = jobIds as [
        string,
        string,
        string,
        string,
        string,
      ];

      await waitFor(
        () => statusOf(long) === 'running' && (queue.get(long).progress?.ratio ?? 0) > 0.05,
      );
      queue.cancel(long);
      await waitFor(() => finished(long));
      expect(statusOf(long)).toBe('canceled');
      expect(existsSync(join(dir, 'v2-longue.mp3.part'))).toBe(false);

      await waitFor(() => [first, third, fourth, fifth].every(finished));
      expect(queue.get(fifth)).toMatchObject({
        status: 'failed',
        error: { code: 'NOT_FOUND', message: 'Le fichier d’origine n’existe plus.' },
      });
      renameSync(moved, paths[4] as string);
      queue.retry(fifth);
      await waitFor(() => finished(fifth));

      for (const id of [first, third, fourth, fifth]) {
        expect(statusOf(id)).toBe('completed');
        expect(streams(queue.get(id).output?.path ?? '')).toEqual(['mp3']);
      }
    },
  );
});
