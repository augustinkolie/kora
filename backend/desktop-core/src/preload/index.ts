// Pont entre l'UI (sandboxée) et le backend. Expose uniquement `window.bridge.invoke` et
// `window.bridge.on` (§4.2). Imports de types seulement : zod n'est pas chargé ici.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { Bridge, IpcResult } from '@app/shared';

// Doivent rester identiques à INVOKE_PREFIX / EVENT_PREFIX (src/ipc/router.ts), non importés
// pour garder le preload minimal.
const INVOKE_PREFIX = 'invoke:';
const EVENT_PREFIX = 'event:';

const bridge: Bridge = {
  async invoke(channel, ...input) {
    try {
      return (await ipcRenderer.invoke(
        `${INVOKE_PREFIX}${String(channel)}`,
        input[0],
      )) as IpcResult<never>;
    } catch {
      return {
        ok: false,
        error: { code: 'INTERNAL', message: 'Le service interne ne répond pas.' },
      } as IpcResult<never>;
    }
  },
  on(event, listener) {
    const channel = `${EVENT_PREFIX}${String(event)}`;
    const wrapped = (_event: IpcRendererEvent, payload: unknown) =>
      (listener as (payload: unknown) => void)(payload);
    ipcRenderer.on(channel, wrapped);
    return () => {
      ipcRenderer.removeListener(channel, wrapped);
    };
  },
};

contextBridge.exposeInMainWorld('bridge', bridge);
