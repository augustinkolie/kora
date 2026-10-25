import type { BinaryName, BinaryState } from '@app/shared';
import { create } from 'zustand';
import { hasBridge, invoke, subscribe } from '../api/bridge';

interface BinariesState {
  states: Partial<Record<BinaryName, BinaryState>>;
  /** Charge l'état de chaque binaire puis suit ses changements (`binaries:state`). */
  init: () => Promise<void>;
  install: (name: BinaryName) => Promise<void>;
  cancel: (name: BinaryName) => Promise<void>;
}

let unsubscribe: (() => void) | undefined;

export const useBinaries = create<BinariesState>((set) => ({
  states: {},

  async init() {
    if (!hasBridge()) return;
    unsubscribe?.();
    // Abonnement d'abord : aucun changement d'état ne peut être manqué entre les deux appels.
    unsubscribe = subscribe('binaries:state', ({ name, state }) =>
      set((current) => ({ states: { ...current.states, [name]: state } })),
    );
    const states = await invoke('binaries:status');
    set((current) => ({ states: { ...states, ...current.states } }));
  },

  async install(name) {
    await invoke('binaries:install', { name });
  },

  async cancel(name) {
    await invoke('binaries:cancel', { name });
  },
}));
