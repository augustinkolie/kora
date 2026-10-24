import type {
  Bridge,
  IpcArgs,
  IpcChannel,
  IpcError,
  IpcEventName,
  IpcEventPayload,
  IpcOutput,
  IpcResult,
} from '@app/shared';

declare global {
  interface Window {
    /** Exposé par le preload de desktop-core ; absent quand l'UI tourne seule dans un navigateur. */
    bridge?: Bridge;
  }
}

/** Erreur d'un appel IPC, avec le code normalisé du contrat. */
export class IpcRequestError extends Error {
  readonly code: IpcError['code'];

  constructor(error: IpcError) {
    super(error.message);
    this.name = 'IpcRequestError';
    this.code = error.code;
  }
}

/** Vrai dans Electron ; faux quand l'UI est ouverte seule (`pnpm --filter @app/desktop-ui dev`). */
export function hasBridge(): boolean {
  return typeof window !== 'undefined' && window.bridge !== undefined;
}

const NO_BRIDGE: IpcError = {
  code: 'INTERNAL',
  message: 'Service indisponible : l’interface est ouverte hors de l’application.',
};

/** Appel brut : renvoie toujours l'enveloppe `{ ok, data | error }`. */
export function invokeRaw<C extends IpcChannel>(
  channel: C,
  ...input: IpcArgs<C>
): Promise<IpcResult<IpcOutput<C>>> {
  if (!window.bridge) return Promise.resolve({ ok: false, error: NO_BRIDGE });
  return window.bridge.invoke(channel, ...input);
}

/** Appel typé qui renvoie les données ou lève `IpcRequestError`. */
export async function invoke<C extends IpcChannel>(
  channel: C,
  ...input: IpcArgs<C>
): Promise<IpcOutput<C>> {
  const result = await invokeRaw(channel, ...input);
  if (!result.ok) throw new IpcRequestError(result.error);
  return result.data;
}

/** Abonnement à un événement du backend ; renvoie la fonction de désabonnement. */
export function subscribe<E extends IpcEventName>(
  event: E,
  listener: (payload: IpcEventPayload<E>) => void,
): () => void {
  if (!window.bridge) return () => {};
  return window.bridge.on(event, listener);
}
