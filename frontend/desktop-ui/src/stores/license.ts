import type { LicenseState } from '@app/shared';
import { entitlements, type Entitlements } from '@app/shared/entitlements';
import { create } from 'zustand';
import { hasBridge, invoke, subscribe } from '../api/bridge';

interface LicenseStore {
  /** `null` tant que l'état n'est pas chargé (ou hors de l'application). */
  state: LicenseState | null;
  init: () => Promise<void>;
  activate: (key: string) => Promise<LicenseState>;
  deactivate: () => Promise<LicenseState>;
}

let unsubscribe: (() => void) | undefined;

/** Licence de cet appareil (§10.4) : offre en vigueur, revalidation, compteur mensuel. */
export const useLicense = create<LicenseStore>((set) => ({
  state: null,

  async init() {
    if (!hasBridge()) return;
    unsubscribe?.();
    unsubscribe = subscribe('license:state', (state) => set({ state }));
    const state = await invoke('license:state');
    set((current) => ({ state: current.state ?? state }));
  },

  async activate(key) {
    const state = await invoke('license:activate', { key });
    set({ state });
    return state;
  },

  async deactivate() {
    const state = await invoke('license:deactivate');
    set({ state });
    return state;
  },
}));

/** Offre en vigueur (Gratuit tant que l'état n'est pas connu). */
export const usePlan = () => useLicense((store) => store.state?.plan ?? 'free');

/** Droits de l'offre en vigueur (mêmes valeurs que le cœur, qui fait foi). */
export const useEntitlements = (): Entitlements => entitlements[usePlan()];
