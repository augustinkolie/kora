import type { ApiError } from '@app/shared';
import {
  Catch,
  HttpException,
  HttpStatus,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ZodType } from 'zod';

/** Partie de la réponse Express utilisée ici. */
interface JsonResponse {
  status(code: number): { json(body: unknown): void };
}

/** Erreur prévue : code stable et message affichable par le desktop et le site. */
export class ApiException extends Error {
  constructor(
    readonly code: ApiError['code'],
    message: string,
    readonly status: number = HttpStatus.BAD_REQUEST,
  ) {
    super(message);
  }
}

/** Valide un corps de requête avec un schéma partagé (§10.3). */
export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new ApiException('VALIDATION', 'Requête invalide.');
  return result.data;
}

/**
 * Toute réponse d'erreur suit `apiErrorSchema` : jamais de trace interne envoyée au client ;
 * les erreurs imprévues sont journalisées et renvoyées comme `INTERNAL`.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<JsonResponse>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: ApiError = { code: 'INTERNAL', message: 'Erreur interne, réessayez plus tard.' };
    if (exception instanceof ApiException) {
      status = exception.status;
      body = { code: exception.code, message: exception.message };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      body =
        status === HttpStatus.TOO_MANY_REQUESTS
          ? { code: 'RATE_LIMIT', message: 'Trop de tentatives. Réessayez dans une minute.' }
          : status === HttpStatus.NOT_FOUND
            ? { code: 'NOT_FOUND', message: 'Adresse inconnue.' }
            : { code: 'VALIDATION', message: 'Requête invalide.' };
    } else {
      console.error('Erreur imprévue', exception);
    }
    response.status(status).json(body);
  }
}
