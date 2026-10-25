import type { IpcErrorCode } from '@app/shared';

export interface MediaFailure {
  /** Code enregistré avec la tâche (journal, filtres). */
  code: string;
  /** Code de l'erreur IPC quand l'analyse échoue. */
  ipcCode: IpcErrorCode;
  message: string;
}

/**
 * Erreurs connues de yt-dlp → message clair (§14 : jamais d'erreur brute). L'ordre compte :
 * la première règle reconnue dans les dernières lignes d'erreur l'emporte.
 */
const RULES: { pattern: RegExp; failure: MediaFailure }[] = [
  {
    pattern: /confirm you.?re not a bot|Sign in to confirm/i,
    failure: {
      code: 'BOT_CHECK',
      ipcCode: 'NETWORK',
      message:
        'Le site bloque temporairement les téléchargements depuis votre connexion (vérification « robot »). Réessayez plus tard ou depuis une autre connexion.',
    },
  },
  {
    pattern:
      /Private video|members-only|Join this channel|requires? (a )?(login|authentication)|account.*(required|needed)|--cookies/i,
    failure: {
      code: 'PRIVATE',
      ipcCode: 'PERMISSION',
      message:
        'Cette vidéo est privée ou réservée à des abonnés : elle ne peut pas être téléchargée.',
    },
  },
  {
    pattern: /not available in your country|geo.?restrict|blocked in your country/i,
    failure: {
      code: 'GEO_BLOCKED',
      ipcCode: 'PERMISSION',
      message: 'Cette vidéo n’est pas disponible dans votre pays.',
    },
  },
  {
    pattern: /Unsupported URL/i,
    failure: {
      code: 'UNSUPPORTED',
      ipcCode: 'VALIDATION',
      message: 'Ce lien n’est pas pris en charge. Collez le lien de la page de la vidéo.',
    },
  },
  {
    pattern: /is not a valid URL|Invalid URL/i,
    failure: { code: 'INVALID_URL', ipcCode: 'VALIDATION', message: 'Ce lien est invalide.' },
  },
  {
    pattern: /Requested format is not available/i,
    failure: {
      code: 'FORMAT',
      ipcCode: 'NOT_FOUND',
      message: 'Cette qualité n’est plus disponible. Analysez à nouveau le lien.',
    },
  },
  {
    pattern: /live event will begin|Premieres in|is_live|This live stream/i,
    failure: {
      code: 'LIVE',
      ipcCode: 'VALIDATION',
      message:
        'Les directs ne peuvent pas être téléchargés. Réessayez une fois la diffusion terminée.',
    },
  },
  {
    pattern:
      /Video unavailable|has been removed|no longer available|HTTP Error 404|HTTP Error 410|: Not found|does not exist/i,
    failure: {
      code: 'NOT_FOUND',
      ipcCode: 'NOT_FOUND',
      message: 'Cette vidéo est introuvable ou n’est plus disponible.',
    },
  },
  {
    pattern: /No space left|Errno 28|disk.?full/i,
    failure: {
      code: 'DISK_FULL',
      ipcCode: 'DISK_FULL',
      message: 'Le disque est plein. Libérez de l’espace puis relancez.',
    },
  },
  {
    pattern: /Permission denied|Errno 13|Access is denied/i,
    failure: {
      code: 'PERMISSION',
      ipcCode: 'PERMISSION',
      message: 'Le dossier de destination n’est pas accessible en écriture.',
    },
  },
  {
    pattern: /ffmpeg|ffprobe|Postprocessing|Conversion failed/i,
    failure: {
      code: 'POSTPROCESS',
      ipcCode: 'INTERNAL',
      message: 'La fusion ou la conversion du fichier a échoué.',
    },
  },
  {
    pattern:
      /timed out|Unable to download|Failed to resolve|getaddrinfo|Connection (refused|reset|aborted)|Network is unreachable|Temporary failure|TransportError|aria2c exited|HTTP Error 5\d\d|IncompleteRead/i,
    failure: {
      code: 'NETWORK',
      ipcCode: 'NETWORK',
      message: 'Le site ne répond pas. Vérifiez votre connexion puis réessayez.',
    },
  },
];

const UNKNOWN: MediaFailure = {
  code: 'UNKNOWN',
  ipcCode: 'INTERNAL',
  message: 'Le média n’a pas pu être récupéré. Réessayez plus tard.',
};

/** Dernières lignes d'erreur de yt-dlp → erreur affichable. */
export function mediaFailure(stderr: readonly string[]): MediaFailure {
  const errors = stderr.filter((line) => line.startsWith('ERROR:'));
  const text = (errors.length > 0 ? errors : stderr).join('\n');
  return RULES.find((rule) => rule.pattern.test(text))?.failure ?? UNKNOWN;
}
