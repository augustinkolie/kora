import { z } from 'zod';
import { downloadCategories, isAbsolutePath, RECENT_DIRS_MAX } from './downloads-values.ts';
import { budgetPeriods, parseClock } from './datasaver-values.ts';
import { cookieBrowsers } from './media-values.ts';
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

const clock = z.string().refine((value) => parseClock(value) !== undefined, 'Heure invalide');

const absoluteDir = z.string().min(1).max(1024).refine(isAbsolutePath, 'Chemin absolu attendu');

/** Schéma de chaque réglage, sans valeur par défaut. */
export const settingsShape = {
  theme: themeSchema,
  language: languageSchema,
  modestMode: modestModeSchema,
  navRailCollapsed: z.boolean(),
  resumeUnfinishedJobs: z.boolean(),
  downloadDir: absoluteDir.nullable(),
  recentDirs: z.array(absoluteDir).max(RECENT_DIRS_MAX),
  categoryDirs: z.partialRecord(z.enum(downloadCategories), absoluteDir),
  speedLimit: z
    .number()
    .int()
    .min(0)
    .max(1024 ** 3),
  segments: z.number().int().min(1).max(64),
  notifyOnComplete: z.boolean(),
  mediaNoticeSeen: z.boolean(),
  mediaCookiesBrowser: z.enum(cookieBrowsers).nullable(),
  budgetPeriod: z.enum(budgetPeriods),
  budgetBytes: z
    .number()
    .int()
    .min(1024 * 1024)
    .max(1024 ** 4),
  budgetOverride: z.string().max(10).nullable(),
  budgetAlerted: z.string().max(10).nullable(),
  meteredConnection: z.boolean(),
  meteredSpeedLimit: z
    .number()
    .int()
    .min(0)
    .max(1024 ** 3),
  offPeakEnabled: z.boolean(),
  offPeakStart: clock,
  offPeakEnd: clock,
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
  downloadDir: settingsShape.downloadDir.default(defaultSettings.downloadDir),
  recentDirs: settingsShape.recentDirs.default(defaultSettings.recentDirs),
  categoryDirs: settingsShape.categoryDirs.default(defaultSettings.categoryDirs),
  speedLimit: settingsShape.speedLimit.default(defaultSettings.speedLimit),
  segments: settingsShape.segments.default(defaultSettings.segments),
  notifyOnComplete: settingsShape.notifyOnComplete.default(defaultSettings.notifyOnComplete),
  mediaNoticeSeen: settingsShape.mediaNoticeSeen.default(defaultSettings.mediaNoticeSeen),
  mediaCookiesBrowser: settingsShape.mediaCookiesBrowser.default(
    defaultSettings.mediaCookiesBrowser,
  ),
  budgetPeriod: settingsShape.budgetPeriod.default(defaultSettings.budgetPeriod),
  budgetBytes: settingsShape.budgetBytes.default(defaultSettings.budgetBytes),
  budgetOverride: settingsShape.budgetOverride.default(defaultSettings.budgetOverride),
  budgetAlerted: settingsShape.budgetAlerted.default(defaultSettings.budgetAlerted),
  meteredConnection: settingsShape.meteredConnection.default(defaultSettings.meteredConnection),
  meteredSpeedLimit: settingsShape.meteredSpeedLimit.default(defaultSettings.meteredSpeedLimit),
  offPeakEnabled: settingsShape.offPeakEnabled.default(defaultSettings.offPeakEnabled),
  offPeakStart: settingsShape.offPeakStart.default(defaultSettings.offPeakStart),
  offPeakEnd: settingsShape.offPeakEnd.default(defaultSettings.offPeakEnd),
} satisfies { [K in SettingKey]: z.ZodType<Settings[K]> });

/** Modification partielle : seules les clés fournies, aucune valeur par défaut injectée. */
export const settingsPatchSchema = z.object(settingsShape).partial().strict();
export type SettingsPatch = Partial<Settings>;
