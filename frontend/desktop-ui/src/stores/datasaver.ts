import type { DataSaverState } from '@app/shared';
import { create } from 'zustand';
import { hasBridge, invoke, subscribe } from '../api/bridge';

interface DataSaverStore {
  /** `null` tant que l'état n'est pas chargé (ou hors de l'application). */
  state: DataSaverState | null;
  /** Charge l'état puis suit ses changements (`datasaver:usage`, `network:state`). */
  init: () => Promise<void>;
  /** Budget atteint : « Continuer quand même » pour la période en cours. */
  continueAnyway: () => Promise<void>;
}

let unsubscribers: Array<() => void> = [];

/** Économie de données (§7.8) : consommation, budget, suspension, réseau. */
export const useDataSaver = create<DataSaverStore>((set) => ({
  state: null,

  async init() {
    if (!hasBridge()) return;
    for (const unsubscribe of unsubscribers) unsubscribe();
    // Abonnements d'abord : aucun changement ne peut être manqué pendant le chargement.
    unsubscribers = [
      subscribe('datasaver:usage', (state) => set({ state })),
      subscribe('network:state', ({ state: network }) =>
        set((current) => (current.state ? { state: { ...current.state, network } } : current)),
      ),
    ];
    const state = await invoke('datasaver:state');
    set((current) => ({ state: current.state ?? state }));
  },

  async continueAnyway() {
    set({ state: await invoke('datasaver:continue') });
  },
}));
