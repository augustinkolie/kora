// Actions sur les fichiers des tâches, communes aux modules (ouvrir, dossier, lien, suppression).
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type Db } from '../src/core/db';
import { JobFiles } from '../src/core/jobs/files';
import { JobQueue } from '../src/core/jobs/queue';
import { JobRepository } from '../src/core/jobs/repository';

let dir: string;
let db: Db;
let queue: JobQueue;
let files: JobFiles;
let clipboard: string[];
let trashed: string[];
let opened: string[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'job-files-test-'));
  db = openDatabase(join(dir, 'data.db'));
  queue = new JobQueue({
    repository: new JobRepository(db),
    onStatus: () => {},
    onProgress: () => {},
    onRemoved: () => {},
  });
  clipboard = [];
  trashed = [];
  opened = [];
  files = new JobFiles(queue, {
    openPath: async (path) => {
      opened.push(path);
      return '';
    },
    showItemInFolder: (path) => opened.push(`dossier:${path}`),
    trashItem: async (path) => {
      trashed.push(path);
      rmSync(path, { force: true });
    },
    writeClipboard: (text) => clipboard.push(text),
  });
});

afterEach(() => {
  queue.shutdown();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('JobFiles', () => {
  it('copier le lien d’un élément de playlist : paramètres internes de yt-dlp retirés', () => {
    const job = queue.enqueue({
      module: 'media',
      title: 'Épisode 1',
      input: {
        url: 'http://exemple.invalid/ep-1.m4a#__youtubedl_smuggle=%7B%22force_videoid%22%7D',
        dir,
        choice: { kind: 'audio', format: 'mp3' },
      },
    });
    files.copyLink(job.id);
    expect(clipboard).toEqual(['http://exemple.invalid/ep-1.m4a']);
  });

  it('suppression avec fichiers : fichiers partiels de chaque flux mis à la corbeille', async () => {
    const video = join(dir, 'clip [clip].fv720.mp4');
    const audio = join(dir, 'clip [clip].fa.m4a');
    for (const path of [`${video}.part`, `${video}.part.aria2`, audio]) writeFileSync(path, 'x');
    const job = queue.enqueue({
      module: 'media',
      title: 'clip',
      input: { url: 'http://x.invalid/', dir },
    });
    queue.cancel(job.id);
    db.prepare('UPDATE jobs SET output = ? WHERE id = ?').run(
      JSON.stringify({ paths: [video, audio] }),
      job.id,
    );
    await files.delete({ jobId: job.id, deleteFile: true });
    expect(trashed.sort()).toEqual([audio, `${video}.part`, `${video}.part.aria2`].sort());
    expect(existsSync(`${video}.part`)).toBe(false);
    expect(() => queue.get(job.id)).toThrow();
  });

  it('ouvrir le dossier d’une tâche sans fichier : dossier de destination', async () => {
    const job = queue.enqueue({
      module: 'media',
      title: 'x',
      input: { url: 'http://x.invalid/', dir },
    });
    await files.openFolder(job.id);
    expect(opened).toEqual([dir]);
    await expect(files.openFile(job.id)).rejects.toThrow('Le fichier n’existe plus');
  });
});
