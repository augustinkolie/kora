import type { ExtensionState } from '@app/shared';
import { create } from 'zustand';
import { hasBridge, invoke, subscribe } from '../api/bridge';

interface ExtensionStore {
  state: ExtensionState | null;
  init: () => Promise<void>;
  newCode: () => Promise<void>;
}

let unsubscribe: (() => void) | undefined;

/** Pont avec l'extension navigateur : port, code d'association, dernière connexion. */
export const useExtension = create<ExtensionStore>((set) => ({
  state: null,

  async init() {
    if (!hasBridge()) return;
    unsubscribe?.();
    unsubscribe = subscribe('extension:state', (state) => set({ state }));
    const state = await invoke('extension:state');
    set((current) => ({ state: current.state ?? state }));
  },

  async newCode() {
    set({ state: await invoke('extension:new-code') });
  },
}));
