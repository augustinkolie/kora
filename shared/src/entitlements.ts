/**
 * Offres Gratuit / PRO (§10.1), sans dépendance : importable par le frontend. Seul endroit où
 * figurent les limites et le prix ; l'EntitlementService du desktop les applique.
 * Règle produit : l'économie de données et le partage local restent gratuits.
 */

export const plans = ['free', 'pro'] as const;
export type Plan = (typeof plans)[number];

export interface Entitlements {
  /** Téléchargements simultanés (module Téléchargements). */
  concurrentDownloads: number;
  /** Segments au plus par téléchargement. */
  segments: number;
  /** Conversions et découpes par mois civil (`null` = illimité). */
  monthlyConversions: number | null;
  /** Éléments d'une playlist ajoutés en une fois (`null` = illimité). */
  playlistItems: number | null;
  /** Transcription : modèles autorisés et durée maximale par fichier (secondes, `null` = illimitée). */
  transcriptionModels: 'tiny' | 'all';
  transcriptionMaxSeconds: number | null;
}

export const entitlements: Record<Plan, Entitlements> = {
  free: {
    concurrentDownloads: 2,
    segments: 8,
    monthlyConversions: 15,
    playlistItems: 20,
    transcriptionModels: 'tiny',
    transcriptionMaxSeconds: 10 * 60,
  },
  pro: {
    concurrentDownloads: 8,
    segments: 32,
    monthlyConversions: null,
    playlistItems: null,
    transcriptionModels: 'all',
    transcriptionMaxSeconds: null,
  },
};

/** Prix de la licence PRO (à vie) : montant entier dans la devise, multiple de 5 (CinetPay). */
export const proPrice = { amount: 75_000, currency: 'GNF' } as const;

/** Tolérance hors ligne entre deux revalidations (§10.2). */
export const OFFLINE_TOLERANCE_DAYS = 21;
/** Revalidation en arrière-plan quand l'échéance approche (§10.4). */
export const REFRESH_AHEAD_DAYS = 7;
/** Un transfert de licence vers un autre appareil par période (§10.2). */
export const TRANSFER_COOLDOWN_DAYS = 30;
