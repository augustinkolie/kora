import type { IpcErrorCode } from '@app/shared';

/** Erreur métier transmise telle quelle au frontend (code normalisé + message actionnable). */
export class AppError extends Error {
  constructor(
    readonly code: IpcErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
