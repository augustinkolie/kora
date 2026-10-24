import type { IpcOutput, Settings, SettingsPatch } from '@app/shared';
import { defaultSettings } from '@app/shared/settings-values';
import { create } from 'zustand';
import { hasBridge, invoke, subscribe } from '../api/bridge';

type AppInfo = IpcOutput<'app:info'>;

interface SettingsState {
  settings: Settings;
  appInfo: AppInfo | null;
  loaded: boolean;
  /** Charge réglages et informations, puis suit les changements venant du backend. */
  init: () => Promise<void>;
  update: (patch: SettingsPatch) => Promise<void>;
}

let unsubscribe: (() => void) | undefined;

export const useSettings = create<SettingsState>((set, get) => ({
  settings: defaultSettings,
  appInfo: null,
  loaded: false,

  async init() {
    if (!hasBridge()) {
      // UI ouverte seule dans un navigateur : réglages par défaut, non persistés.
      set({ loaded: true });
      return;
    }
    const [settings, appInfo] = await Promise.all([invoke('settings:get'), invoke('app:info')]);
    set({ settings, appInfo, loaded: true });
    unsubscribe?.();
    unsubscribe = subscribe('settings:changed', (next) => {
      const modestChanged = next.modestMode !== get().settings.modestMode;
      set({ settings: next });
      if (modestChanged) void invoke('app:info').then((info) => set({ appInfo: info }));
    });
  },

  async update(patch) {
    if (!hasBridge()) {
      set({ settings: { ...get().settings, ...patch } });
      return;
    }
    // Affichage immédiat ; la valeur confirmée par le backend fait foi.
    const previous = get().settings;
    set({ settings: { ...previous, ...patch } });
    try {
      set({ settings: await invoke('settings:set', patch) });
    } catch (error) {
      set({ settings: previous });
      throw error;
    }
  },
}));

/** Mode PC modeste effectif (§8). */
export function useModestMode(): boolean {
  return useSettings((state) => state.appInfo?.modestMode ?? false);
}
