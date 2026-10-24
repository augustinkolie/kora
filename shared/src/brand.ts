/**
 * Seul endroit du code où figure le nom du produit.
 * Tout identifiant visible (nom, appId, schéma de protocole, préfixe de clé) est calculé d'ici.
 */
const productName = 'Kora';
const id = productName.toLowerCase();

export const brand = {
  productName,
  /** Identifiant technique en minuscules, sans espace. */
  id,
  /** Identifiant d'application (Windows AppUserModelID, bundle Linux). */
  appId: `app.${id}.desktop`,
  /** Schéma du protocole de lecture des fichiers locaux (Phase 6). */
  mediaScheme: `${id}-media`,
  /** Préfixe des clés de licence remises à l'utilisateur (Phase 8). */
  licenseKeyPrefix: productName.toUpperCase(),
  /**
   * URLs provisoires : le domaine n'est pas encore choisi (voir « Questions ouvertes » dans PROGRESS).
   * `.invalid` est un domaine réservé qui ne se résout jamais.
   */
  urls: {
    website: `https://${id}.invalid`,
    api: `https://api.${id}.invalid`,
    binariesManifest: `https://${id}.invalid/binaries/manifest.json`,
  },
} as const;

export type Brand = typeof brand;
