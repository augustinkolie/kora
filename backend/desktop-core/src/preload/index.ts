// Pont entre l'UI (sandboxée) et le backend. Expose uniquement `window.bridge.invoke` et
// `window.bridge.on` (§4.2). Imports de types seulement : zod n'est pas chargé ici.
import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type { Bridge, IpcResult } from '@app/shared';

// Doivent rester identiques à INVOKE_PREFIX / EVENT_PREFIX (src/ipc/router.ts), non importés
// pour garder le preload minimal.
const INVOKE_PREFIX = 'invoke:';
const EVENT_PREFIX = 'event:';
// Identique à DROP_CHANNEL (src/ipc/router.ts).
const DROP_CHANNEL = 'drop:files';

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

/**
 * Glisser-déposer de fichiers (§4.2) : seul le preload connaît le chemin d'un fichier déposé par
 * le système. Les dépôts sur une zone `data-drop-target` sont transmis au processus principal,
 * qui vérifie l'émetteur et les fichiers puis prévient l'interface (`files:dropped`). Un `File`
 * fabriqué par la page n'a pas de chemin : il est ignoré. Rien n'est ajouté à `window.bridge`.
 */
document.addEventListener(
  'drop',
  (event) => {
    const zone =
      event.target instanceof Element ? event.target.closest('[data-drop-target]') : null;
    const target = zone?.getAttribute('data-drop-target');
    if (!target || !event.dataTransfer) return;
    const paths = Array.from(event.dataTransfer.files)
      .map((file) => webUtils.getPathForFile(file))
      .filter((path) => path.length > 0);
    if (paths.length > 0) ipcRenderer.send(DROP_CHANNEL, { target, paths });
  },
  true,
);
