/**
 * Seul endroit du code où figure le nom du produit.
 * Tout identifiant visible (nom, appId, schéma de protocole, préfixe de clé) est calculé d'ici.
 */
const productName = 'Kora';
const id = productName.toLowerCase();
/** Compte GitHub du dépôt public, qui héberge aussi le miroir des binaires (releases). */
const githubOwner = 'augustinkolie';
/**
 * Domaine du site et de l'API : pas encore choisi (voir « Questions ouvertes » dans PROGRESS).
 * `.invalid` est un domaine réservé qui ne se résout jamais.
 */
const domain = `${id}.invalid`;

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
  /** Adresse de contact affichée sur le site (page Contact, CGU). */
  contactEmail: `contact@${domain}`,
  urls: {
    website: `https://${domain}`,
    api: `https://api.${domain}`,
    /** Manifeste des binaires : le fichier embarqué, lu sur la branche main du dépôt public (voir DECISIONS). */
    binariesManifest: `https://raw.githubusercontent.com/${githubOwner}/${id}/main/backend/desktop-core/resources/binaries/manifest.json`,
    /** Releases du dépôt public où sont mis en miroir les binaires. */
    binariesMirror: `https://github.com/${githubOwner}/${id}/releases/download/`,
  },
} as const;

export type Brand = typeof brand;
