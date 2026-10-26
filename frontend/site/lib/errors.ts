import type { Dictionary } from '../content/fr';
import { ApiRequestError } from './api';
import type { ApiMessages } from './islands';

/** Messages d'erreur de l'API dans la langue de la page (transmis aux îlots). */
export function apiMessages(t: Dictionary): ApiMessages {
  return { networkError: t.common.networkError, errors: t.common.errors };
}

/** Message affichable d'une erreur de l'API. */
export function errorMessage(error: unknown, messages: ApiMessages): string {
  const fallback = messages.errors.default ?? '';
  if (!(error instanceof ApiRequestError)) return fallback;
  if (error.code === 'NETWORK') return messages.networkError;
  return messages.errors[error.code] ?? fallback;
}
