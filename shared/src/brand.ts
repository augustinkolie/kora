/**
 * Seul endroit du code où figure le nom du produit.
 * Tout identifiant visible (nom, appId, schéma de protocole, préfixe de clé) est calculé d'ici.
 */
const productName = 'Kora';
const id = productName.toLowerCase();
/** Compte GitHub qui héberge le code et le miroir des binaires. */
const githubOwner = 'augustinkolie';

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
   * Clé publique Ed25519 (SPKI en base64) qui vérifie hors ligne les jetons de licence (§10.2).
   * La clé privée correspondante n'est jamais dans le dépôt (backend/api/.env, LICENSE_PRIVATE_KEY).
   */
  licensePublicKey: 'MCowBQYDK2VwAyEAchSw9LMSYqKN/X7HZOXGOZPVwD7YIOgcC66f9r53c20=',
  urls: {
    /**
     * Site et API : le domaine n'est pas encore choisi (voir « Questions ouvertes » dans PROGRESS).
     * `.invalid` est un domaine réservé qui ne se résout jamais.
     */
    website: `https://${id}.invalid`,
    api: `https://api.${id}.invalid`,
    /** Manifeste des binaires, publié dans le dépôt public de miroir (voir DECISIONS). */
    binariesManifest: `https://raw.githubusercontent.com/${githubOwner}/${id}-binaries/main/manifest.json`,
  },
} as const;

export type Brand = typeof brand;
