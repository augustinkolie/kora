import { brand } from '@app/shared/brand';

/**
 * Serveur de licences appelé par le navigateur. Remplaçable à la construction du site
 * (`NEXT_PUBLIC_API_URL`) pour le développement et les tests.
 */
export const apiUrl = process.env.NEXT_PUBLIC_API_URL || brand.urls.api;

/** Le domaine définitif n'est pas encore choisi : paiement et récupération fermés. */
export const serviceOpen = !new URL(apiUrl).hostname.endsWith('.invalid');
