import { apiErrorSchema, type ApiError } from '@app/shared';
import { AppError } from '../errors';

/** Erreur renvoyée par le serveur de licences (code stable, message affichable). */
export class LicenseApiError extends Error {
  constructor(
    readonly code: ApiError['code'],
    message: string,
  ) {
    super(message);
  }
}

/**
 * Client du serveur de licences (§10.3) : JSON, délai de 15 s. Serveur injoignable → erreur
 * `NETWORK` claire ; erreur du serveur → `LicenseApiError` avec son message.
 */
export class LicenseClient {
  constructor(
    private readonly baseUrl: string | undefined,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get available(): boolean {
    return this.baseUrl !== undefined;
  }

  async post<T>(path: string, body: unknown): Promise<T> {
    if (!this.baseUrl) {
      throw new AppError('NETWORK', 'Le service des licences n’est pas encore en ligne.');
    }
    let response: Response;
    try {
      response = await this.fetchImpl(new URL(path, this.baseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new AppError(
        'NETWORK',
        'Le service des licences ne répond pas. Vérifiez votre connexion.',
      );
    }
    const data: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const error = apiErrorSchema.safeParse(data);
      if (error.success) throw new LicenseApiError(error.data.code, error.data.message);
      throw new AppError('NETWORK', 'Le service des licences a renvoyé une réponse inattendue.');
    }
    return data as T;
  }
}
