import { finishedJobStatuses, type Job } from '@app/shared';
import { existsSync } from 'node:fs';
import { z } from 'zod';
import { AppError } from '../errors';
import type { JobQueue } from './queue';

/** API du système utilisée par les actions sur les fichiers des tâches (injectée, testable). */
export interface FileSystemApi {
  openPath: (path: string) => Promise<string>;
  showItemInFolder: (path: string) => void;
  trashItem: (path: string) => Promise<void>;
  writeClipboard: (text: string) => void;
}

/** Champs communs aux entrées des tâches qui produisent un fichier (liens, torrents, médias). */
const fileInputSchema = z.object({
  url: z.string().optional(),
  source: z.string().optional(),
  dir: z.string().optional(),
});

/** Fichiers partiels laissés à côté du fichier : reprise d'aria2, téléchargements de yt-dlp. */
const PARTIAL_SUFFIXES = ['', '.aria2', '.part', '.part.aria2', '.ytdl'];

/**
 * Actions sur le fichier produit par une tâche, communes à tous les modules : ouvrir le fichier,
 * ouvrir son dossier, copier le lien d'origine, supprimer (fichier à la corbeille, §7.6).
 */
export class JobFiles {
  constructor(
    private readonly queue: JobQueue,
    private readonly system: FileSystemApi,
  ) {}

  async openFile(jobId: string): Promise<void> {
    const job = this.queue.get(jobId);
    const path = job.output?.path;
    if (job.status !== 'completed' || !path || !existsSync(path)) {
      throw new AppError('NOT_FOUND', 'Le fichier n’existe plus à cet emplacement.');
    }
    const error = await this.system.openPath(path);
    if (error) throw new AppError('NOT_FOUND', 'Aucun programme ne permet d’ouvrir ce fichier.');
  }

  async openFolder(jobId: string): Promise<void> {
    const job = this.queue.get(jobId);
    const path = job.output?.path;
    if (path && existsSync(path)) {
      this.system.showItemInFolder(path);
      return;
    }
    const dir = this.inputOf(job).dir;
    if (!dir || !existsSync(dir)) throw new AppError('NOT_FOUND', 'Ce dossier n’existe plus.');
    await this.system.openPath(dir);
  }

  copyLink(jobId: string): void {
    const input = this.inputOf(this.queue.get(jobId));
    const link = input.url ?? input.source;
    if (!link) throw new AppError('NOT_FOUND', 'Cette tâche n’a pas de lien.');
    // Élément de playlist : yt-dlp ajoute ses propres paramètres après `#__youtubedl_smuggle`.
    this.system.writeClipboard(link.replace(/#__youtubedl_smuggle=.*$/, ''));
  }

  /** Retire la tâche ; si elle est en cours, elle est d'abord annulée. Corbeille, jamais suppression définitive. */
  async delete({ jobId, deleteFile }: { jobId: string; deleteFile: boolean }): Promise<void> {
    let job = this.queue.get(jobId);
    if (!finishedJobStatuses.includes(job.status)) {
      this.queue.cancel(jobId);
      job = await this.waitUntilFinished(jobId);
    }
    if (deleteFile) {
      // Fichier final, et fichiers partiels d'une tâche arrêtée en cours de route (`paths`).
      const paths = new Set([job.output?.path, ...(job.output?.paths ?? [])]);
      for (const path of paths) {
        if (!path) continue;
        for (const suffix of PARTIAL_SUFFIXES) {
          if (existsSync(path + suffix)) await this.system.trashItem(path + suffix);
        }
      }
    }
    this.queue.remove(jobId);
  }

  private inputOf(job: Job): z.infer<typeof fileInputSchema> {
    const parsed = fileInputSchema.safeParse(job.input);
    return parsed.success ? parsed.data : {};
  }

  private async waitUntilFinished(jobId: string): Promise<Job> {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const job = this.queue.get(jobId);
      if (finishedJobStatuses.includes(job.status)) return job;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new AppError('INTERNAL', 'La tâche ne s’arrête pas. Réessayez.');
  }
}
