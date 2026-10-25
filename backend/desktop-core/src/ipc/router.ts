import {
  ipcContract,
  isIpcChannel,
  type IpcChannel,
  type IpcError,
  type IpcOutput,
  type IpcResult,
} from '@app/shared';
import type { z } from 'zod';
import { AppError } from '../core/errors';
import type { Logger } from '../core/logger';

type ParsedInput<C extends IpcChannel> = z.output<(typeof ipcContract)[C]['input']>;

export type IpcHandler<C extends IpcChannel> = (
  input: ParsedInput<C>,
) => IpcOutput<C> | Promise<IpcOutput<C>>;

export type IpcHandlers = { [C in IpcChannel]: IpcHandler<C> };

/** Préfixe des canaux Electron : seuls ces canaux sont accessibles depuis le preload. */
export const INVOKE_PREFIX = 'invoke:';
/** Fichiers déposés, envoyés par le preload (pas un canal d'appel du contrat). */
export const DROP_CHANNEL = 'drop:files';
export const EVENT_PREFIX = 'event:';

export interface RouterOptions {
  handlers: IpcHandlers;
  /** Vérifie que l'appel vient bien de l'UI de l'application (§4.1). */
  isTrustedSender: (senderUrl: string | undefined) => boolean;
  logger?: Logger;
}

export interface Router {
  dispatch(
    channel: string,
    rawInput: unknown,
    senderUrl: string | undefined,
  ): Promise<IpcResult<unknown>>;
}

function failure(code: IpcError['code'], message: string): IpcResult<never> {
  return { ok: false, error: { code, message } };
}

/**
 * Routeur IPC : valide l'entrée avec zod, appelle le handler, valide la sortie et renvoie
 * l'enveloppe `{ ok, data | error }`. Aucune exception brute ne remonte au frontend.
 */
export function createRouter({ handlers, isTrustedSender, logger }: RouterOptions): Router {
  return {
    async dispatch(channel, rawInput, senderUrl) {
      if (!isTrustedSender(senderUrl)) {
        logger?.warn('Appel IPC refusé : émetteur inconnu', { channel, senderUrl });
        return failure('PERMISSION', 'Origine non autorisée.');
      }
      if (!isIpcChannel(channel)) {
        return failure('NOT_FOUND', `Canal inconnu : ${channel}`);
      }

      const contract = ipcContract[channel];
      const input = contract.input.safeParse(rawInput);
      if (!input.success) {
        logger?.warn('Entrée IPC invalide', { channel, issues: input.error.issues });
        return failure('VALIDATION', 'Données envoyées invalides.');
      }

      try {
        const handler = handlers[channel] as (input: unknown) => unknown;
        const data = await handler(input.data);
        const output = contract.output.safeParse(data);
        if (!output.success) {
          logger?.error('Sortie IPC non conforme au contrat', {
            channel,
            issues: output.error.issues,
          });
          return failure('INTERNAL', 'Réponse interne invalide.');
        }
        return { ok: true, data: output.data };
      } catch (error) {
        if (error instanceof AppError) return failure(error.code, error.message);
        logger?.error(`Erreur dans le handler ${channel}`, error);
        return failure('INTERNAL', 'Une erreur inattendue est survenue. Consultez les journaux.');
      }
    },
  };
}
