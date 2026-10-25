import { z } from 'zod';
import { binaryNameSchema, binaryStateSchema, binaryStatesSchema } from '../binaries.ts';
import { jobProgressBatchSchema, jobStatusChangeSchema } from '../jobs.ts';
import { settingsPatchSchema, settingsSchema } from '../settings.ts';

/**
 * Contrat IPC unique (§4.2). Chaque canal déclare son entrée et sa sortie ;
 * le routeur du backend valide les deux, le client du frontend en déduit ses types.
 */
export const ipcContract = {
  'app:info': {
    input: z.undefined(),
    output: z.object({
      productName: z.string(),
      version: z.string(),
      platform: z.string(),
      arch: z.string(),
      /** Mode PC modeste effectif (détection matérielle ou choix de l'utilisateur). */
      modestMode: z.boolean(),
      /** Résultat brut de la détection matérielle (§8). */
      modestHardware: z.boolean(),
    }),
  },
  'settings:get': {
    input: z.undefined(),
    output: settingsSchema,
  },
  'settings:set': {
    input: settingsPatchSchema,
    output: settingsSchema,
  },
  'window:minimize': { input: z.undefined(), output: z.undefined() },
  'window:toggle-maximize': { input: z.undefined(), output: z.undefined() },
  'window:close': { input: z.undefined(), output: z.undefined() },
  'window:get-state': {
    input: z.undefined(),
    output: z.object({ maximized: z.boolean() }),
  },
  /** État de chaque binaire externe (§5.3). */
  'binaries:status': {
    input: z.undefined(),
    output: binaryStatesSchema,
  },
  /** Démarre (ou reprend) l'installation ; la progression arrive par `binaries:state`. */
  'binaries:install': {
    input: z.object({ name: binaryNameSchema }).strict(),
    output: z.undefined(),
  },
  'binaries:cancel': {
    input: z.object({ name: binaryNameSchema }).strict(),
    output: z.undefined(),
  },
} as const;

export type IpcContract = typeof ipcContract;
export type IpcChannel = keyof IpcContract;
export type IpcInput<C extends IpcChannel> = z.input<IpcContract[C]['input']>;
export type IpcOutput<C extends IpcChannel> = z.output<IpcContract[C]['output']>;
/** Arguments d'appel : aucun pour un canal sans entrée, sinon l'entrée. */
export type IpcArgs<C extends IpcChannel> = [IpcInput<C>] extends [undefined] ? [] : [IpcInput<C>];

export const networkStateSchema = z.enum(['online', 'unstable', 'offline']);

/** Événements backend → frontend. */
export const ipcEvents = {
  'jobs:progress': jobProgressBatchSchema,
  'jobs:status': jobStatusChangeSchema,
  'network:state': z.object({ state: networkStateSchema }),
  'settings:changed': settingsSchema,
  'window:state': z.object({ maximized: z.boolean() }),
  'binaries:state': z.object({ name: binaryNameSchema, state: binaryStateSchema }),
} as const;

export type IpcEventName = keyof typeof ipcEvents;
export type IpcEventPayload<E extends IpcEventName> = z.output<(typeof ipcEvents)[E]>;

export const ipcErrorCodes = [
  'VALIDATION',
  'NOT_FOUND',
  'BINARY_MISSING',
  'NETWORK',
  'DISK_FULL',
  'PERMISSION',
  'LICENSE_REQUIRED',
  'LIMIT_REACHED',
  'INTERNAL',
] as const;
export type IpcErrorCode = (typeof ipcErrorCodes)[number];

export interface IpcError {
  code: IpcErrorCode;
  message: string;
}

/** Enveloppe de réponse : jamais d'exception brute vers le frontend. */
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError };

export function isIpcChannel(value: unknown): value is IpcChannel {
  return typeof value === 'string' && Object.hasOwn(ipcContract, value);
}

export function isIpcEventName(value: unknown): value is IpcEventName {
  return typeof value === 'string' && Object.hasOwn(ipcEvents, value);
}

/**
 * API exposée par le preload sous `window.bridge` : rien d'autre n'est accessible au frontend.
 */
export interface Bridge {
  invoke<C extends IpcChannel>(channel: C, ...input: IpcArgs<C>): Promise<IpcResult<IpcOutput<C>>>;
  on<E extends IpcEventName>(event: E, listener: (payload: IpcEventPayload<E>) => void): () => void;
}
