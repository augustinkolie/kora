import { brand } from '../brand.ts';

export type CspMode = 'production' | 'development';

/** Origine du serveur Vite en développement (voir frontend/desktop-ui/vite.config.ts). */
export const DEV_SERVER_ORIGIN = 'http://localhost:5173';

/**
 * CSP du frontend du desktop (§4.1).
 * La variante de développement n'existe que pour le serveur Vite : elle n'est jamais construite.
 */
export function buildCsp(mode: CspMode): string {
  const media = `${brand.mediaScheme}:`;
  const dev = mode === 'development';
  const ws = DEV_SERVER_ORIGIN.replace(/^http/, 'ws');

  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': dev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    'style-src': dev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    'img-src': ["'self'", 'data:', media],
    'media-src': ["'self'", media],
    'font-src': ["'self'"],
    'connect-src': dev ? ["'self'", ws] : ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
  };

  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}
