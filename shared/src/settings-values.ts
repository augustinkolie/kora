/**
 * Valeurs possibles et valeurs par défaut des réglages, sans dépendance :
 * importables par le frontend sans embarquer zod. Les schémas sont dans settings.ts.
 */
export const themes = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof themes)[number];

export const languages = ['fr', 'en'] as const;
export type Language = (typeof languages)[number];

/** `auto` = détection matérielle (§8), `on` / `off` = choix de l'utilisateur. */
export const modestModes = ['auto', 'on', 'off'] as const;
export type ModestModePreference = (typeof modestModes)[number];

export interface Settings {
  theme: ThemePreference;
  language: Language;
  modestMode: ModestModePreference;
  navRailCollapsed: boolean;
  resumeUnfinishedJobs: boolean;
}

export const defaultSettings: Readonly<Settings> = {
  theme: 'system',
  language: 'fr',
  modestMode: 'auto',
  navRailCollapsed: false,
  resumeUnfinishedJobs: true,
};
