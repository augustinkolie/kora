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
 * la première règle reconnue dans les dernières lignes d'erreur l'emporte. `browser` : nom du
 * navigateur dont la session est utilisée, s'il y en a un.
 */
function rules(browser: string | undefined): { pattern: RegExp; failure: MediaFailure }[] {
  return [
    {
      // Session chiffrée pour le seul navigateur (Chrome, Edge… sous Windows) : jamais lisible.
      pattern: /DPAPI|app.?bound|Could not copy Chrome cookie database/i,
      failure: {
        code: 'COOKIES',
        ipcCode: 'AUTH_REQUIRED',
        message: `${browser ?? 'Ce navigateur'} protège sa session : elle ne peut pas être utilisée. Choisissez Firefox, connecté à votre compte YouTube.`,
      },
    },
    {
      // Session du navigateur illisible (profil absent, base verrouillée…).
      pattern:
        /cookies? database|Failed to decrypt|DPAPI|failed to load cookies|could not find .* cookies/i,
      failure: {
        code: 'COOKIES',
        ipcCode: 'AUTH_REQUIRED',
        message: `La session de ${browser ?? 'votre navigateur'} n’a pas pu être utilisée. Fermez complètement ce navigateur puis réessayez, ou choisissez-en un autre (Firefox est le plus fiable).`,
      },
    },
    {
      pattern: /confirm you.?re not a bot|Sign in to confirm/i,
      failure: browser
        ? {
            code: 'BOT_CHECK',
            ipcCode: 'AUTH_REQUIRED',
            message: `YouTube demande toujours une vérification. Ouvrez YouTube dans ${browser}, connectez-vous à votre compte, puis réessayez.`,
          }
        : {
            code: 'BOT_CHECK',
            ipcCode: 'AUTH_REQUIRED',
            message:
              'YouTube demande une vérification depuis votre connexion. Utilisez la session de votre navigateur pour continuer.',
          },
    },
    {
      pattern:
        /Private video|members-only|Join this channel|requires? (a )?(login|authentication)|account.*(required|needed)|--cookies/i,
      failure: {
        code: 'PRIVATE',
        ipcCode: 'AUTH_REQUIRED',
        message: browser
          ? `Cette vidéo est privée ou réservée, et la session de ${browser} n’y donne pas accès.`
          : 'Cette vidéo est privée ou réservée à des abonnés. Si votre compte y a accès, utilisez la session de votre navigateur.',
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
      // Fichier partiel disparu (application arrêtée en plein téléchargement, antivirus…).
      pattern:
        /WinError 2|Le fichier spécifié est introuvable|The system cannot find the file|No such file or directory/i,
      failure: {
        code: 'FILE_MISSING',
        ipcCode: 'NOT_FOUND',
        message:
          'Un fichier temporaire du téléchargement a disparu. Relancez la tâche : elle repartira proprement.',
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
      // Lecteur ou serveur qui refuse l'application (Referer, session) : le réseau n'y est pour rien.
      pattern: /HTTP Error 403|403: Forbidden/i,
      failure: {
        code: 'FORBIDDEN',
        ipcCode: 'AUTH_REQUIRED',
        message:
          'Le site refuse l’accès à cette vidéo. Envoyez-la depuis la page où elle est lue, avec le bouton de l’extension, ou utilisez la session de votre navigateur.',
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
}

const UNKNOWN: MediaFailure = {
  code: 'UNKNOWN',
  ipcCode: 'INTERNAL',
  message: 'Le média n’a pas pu être récupéré. Réessayez plus tard.',
};

/** Dernières lignes d'erreur de yt-dlp → erreur affichable. */
export function mediaFailure(stderr: readonly string[], browser?: string): MediaFailure {
  const errors = stderr.filter((line) => line.startsWith('ERROR:'));
  const text = (errors.length > 0 ? errors : stderr).join('\n');
  return rules(browser).find((rule) => rule.pattern.test(text))?.failure ?? UNKNOWN;
}
