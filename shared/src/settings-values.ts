import type { DownloadCategory } from './downloads-values.ts';
import type { BudgetPeriod } from './datasaver-values.ts';
import type { CookieBrowser } from './media-values.ts';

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
  /** Dossier de téléchargement par défaut ; `null` = dossier Téléchargements du système. */
  downloadDir: string | null;
  /** Derniers dossiers utilisés, du plus récent au plus ancien (5 au plus, §7.1). */
  recentDirs: string[];
  /** Dossier mémorisé par catégorie de fichier (§7.1). */
  categoryDirs: Partial<Record<DownloadCategory, string>>;
  /** Limite de vitesse globale en octets par seconde ; 0 = illimitée. */
  speedLimit: number;
  /** Segments par téléchargement (§7.1). */
  segments: number;
  /** Notification du système à la fin d'un téléchargement. */
  notifyOnComplete: boolean;
  /** Message sur les droits d'auteur du module Médias déjà lu (affiché une seule fois, §7.2). */
  mediaNoticeSeen: boolean;
  /**
   * Navigateur dont la session est utilisée par yt-dlp pour les sites qui l'exigent ;
   * `null` = jamais (par défaut, choix explicite de l'utilisateur).
   */
  mediaCookiesBrowser: CookieBrowser | null;
  /** Budget data (§7.8) : période (`none` = aucun budget) et montant en octets. */
  budgetPeriod: BudgetPeriod;
  budgetBytes: number;
  /** Période (« AAAA-MM-JJ » ou « AAAA-MM ») où l'utilisateur a choisi « Continuer quand même ». */
  budgetOverride: string | null;
  /** Période dont l'alerte des 80 % a déjà été affichée (une seule fois par période). */
  budgetAlerted: string | null;
  /** Connexion mesurée (§7.8) : pas de mise à jour automatique, limite de vitesse dédiée. */
  meteredConnection: boolean;
  /** Limite de vitesse (octets/s) appliquée en connexion mesurée ; 0 = aucune en plus. */
  meteredSpeedLimit: number;
  /** Heures creuses (§7.8) : les tâches « Plus tard » ne tournent que dans cette plage. */
  offPeakEnabled: boolean;
  offPeakStart: string;
  offPeakEnd: string;
}

export const defaultSettings: Readonly<Settings> = {
  theme: 'system',
  language: 'fr',
  modestMode: 'auto',
  navRailCollapsed: false,
  resumeUnfinishedJobs: true,
  downloadDir: null,
  recentDirs: [],
  categoryDirs: {},
  speedLimit: 0,
  segments: 16,
  notifyOnComplete: true,
  mediaNoticeSeen: false,
  mediaCookiesBrowser: null,
  budgetPeriod: 'none',
  budgetBytes: 2048 * 1024 * 1024,
  budgetOverride: null,
  budgetAlerted: null,
  meteredConnection: false,
  meteredSpeedLimit: 0,
  offPeakEnabled: false,
  offPeakStart: '00:00',
  offPeakEnd: '06:00',
};
