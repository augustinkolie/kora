import type { IncomingLink } from '@app/shared';
import { create } from 'zustand';
import { hasBridge, invoke, subscribe } from '../api/bridge';

interface IncomingStore {
  /** Lien reçu de l'extension, pas encore ouvert par son module. */
  link: (IncomingLink & { id: number }) | null;
  init: () => Promise<void>;
  /** Le module concerné prend le lien (une seule fois). */
  take: (target: IncomingLink['target']) => IncomingLink | null;
  /** Lien traité (boîte fermée). */
  clear: (id: number) => void;
}

let unsubscribe: (() => void) | undefined;
let counter = 0;

/** Liens envoyés par l'extension navigateur (§12) : ouverts dans Médias ou Téléchargements. */
export const useIncoming = create<IncomingStore>((set, get) => ({
  link: null,

  async init() {
    if (!hasBridge()) return;
    const receive = (link: IncomingLink) => {
      counter += 1;
      set({ link: { ...link, id: counter } });
      // Reçu en direct : il n'est plus en attente dans le processus principal.
      void invoke('extension:take-pending').catch(() => undefined);
    };
    unsubscribe?.();
    unsubscribe = subscribe('extension:incoming', receive);
    // Lien reçu pendant le chargement de l'interface.
    const pending = await invoke('extension:take-pending');
    if (pending) receive(pending);
  },

  clear(id) {
    if (get().link?.id === id) set({ link: null });
  },

  take(target) {
    const { link } = get();
    if (!link || link.target !== target) return null;
    set({ link: null });
    return link;
  },
}));
