// Appels du navigateur au serveur de licences (§10.3). Réponses vérifiées à la main : zod
// alourdirait le JavaScript du site (§11, page légère).
import type { ApiError, ReleasesResponse } from '@app/shared';
import { apiUrl } from './config';

export type ApiErrorCode = ApiError['code'] | 'NETWORK';

export class ApiRequestError extends Error {
  constructor(readonly code: ApiErrorCode) {
    super(code);
  }
}

async function request(path: string, init?: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(new URL(path, apiUrl), {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    });
  } catch {
    throw new ApiRequestError('NETWORK');
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code =
      body && typeof body === 'object' && 'code' in body && typeof body.code === 'string'
        ? (body.code as ApiError['code'])
        : 'INTERNAL';
    throw new ApiRequestError(code);
  }
  return body;
}

const post = (path: string, body: object) =>
  request(path, { method: 'POST', body: JSON.stringify(body) });

function field(body: unknown, name: string): string {
  const value = body && typeof body === 'object' ? (body as Record<string, unknown>)[name] : null;
  if (typeof value !== 'string') throw new ApiRequestError('INTERNAL');
  return value;
}

/** Commande PRO : adresse de la page de paiement du prestataire. */
export async function checkout(email: string, lang: 'fr' | 'en'): Promise<string> {
  const paymentUrl = new URL(field(await post('/checkout', { email, lang }), 'paymentUrl'));
  // Seule une page sécurisée est suivie (http seulement vers un serveur de développement local).
  const local = new URL(apiUrl).protocol === 'http:';
  if (paymentUrl.protocol !== 'https:' && !(local && paymentUrl.protocol === 'http:')) {
    throw new ApiRequestError('PAYMENT');
  }
  return paymentUrl.href;
}

export async function requestRecovery(email: string): Promise<void> {
  await post('/licenses/recover/request', { email });
}

export async function verifyRecovery(email: string, code: string): Promise<string> {
  return field(await post('/licenses/recover/verify', { email, code }), 'key');
}

/** Dernière version publiée et ses fichiers par système. */
export async function latestRelease(): Promise<ReleasesResponse> {
  const body = await request('/releases/latest');
  const value = body as Partial<ReleasesResponse> | null;
  if (
    !value ||
    !Array.isArray(value.files) ||
    (value.version !== null && typeof value.version !== 'string')
  ) {
    throw new ApiRequestError('INTERNAL');
  }
  return {
    version: value.version ?? null,
    files: value.files.filter(
      (file) =>
        typeof file?.platform === 'string' &&
        typeof file.arch === 'string' &&
        typeof file.url === 'string' &&
        /^https:\/\//.test(file.url) &&
        typeof file.size === 'number' &&
        typeof file.sha256 === 'string',
    ),
  };
}
