import { z } from 'zod';
import {
  defaultSettings,
  languages,
  modestModes,
  themes,
  type Settings,
} from './settings-values.ts';

export * from './settings-values.ts';

export const themeSchema = z.enum(themes);
export const languageSchema = z.enum(languages);
export const modestModeSchema = z.enum(modestModes);

/** Schéma de chaque réglage, sans valeur par défaut. */
export const settingsShape = {
  theme: themeSchema,
  language: languageSchema,
  modestMode: modestModeSchema,
  navRailCollapsed: z.boolean(),
  resumeUnfinishedJobs: z.boolean(),
} as const satisfies { [K in keyof Settings]: z.ZodType<Settings[K]> };

export type SettingKey = keyof Settings;

/**
 * Réglages complets : une clé absente prend sa valeur par défaut.
 * (Une valeur stockée invalide est remplacée par son défaut clé par clé, voir SettingsService.)
 */
export const settingsSchema = z.object({
  theme: settingsShape.theme.default(defaultSettings.theme),
  language: settingsShape.language.default(defaultSettings.language),
  modestMode: settingsShape.modestMode.default(defaultSettings.modestMode),
  navRailCollapsed: settingsShape.navRailCollapsed.default(defaultSettings.navRailCollapsed),
  resumeUnfinishedJobs: settingsShape.resumeUnfinishedJobs.default(
    defaultSettings.resumeUnfinishedJobs,
  ),
} satisfies { [K in SettingKey]: z.ZodType<Settings[K]> });

/** Modification partielle : seules les clés fournies, aucune valeur par défaut injectée. */
export const settingsPatchSchema = z.object(settingsShape).partial().strict();
export type SettingsPatch = Partial<Settings>;
