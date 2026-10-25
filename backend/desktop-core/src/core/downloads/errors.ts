/**
 * Codes d'erreur d'aria2 (« EXIT STATUS » de la documentation) → code de tâche et message
 * actionnable (§9.6 : ce qui s'est passé + quoi faire).
 */
const MESSAGES: Record<number, [code: string, message: string]> = {
  2: ['TIMEOUT', 'Le serveur ne répond plus. Réessayez plus tard.'],
  3: ['NOT_FOUND', 'Le fichier est introuvable sur le serveur. Vérifiez le lien.'],
  4: ['NOT_FOUND', 'Le fichier est introuvable sur le serveur. Vérifiez le lien.'],
  5: ['TOO_SLOW', 'La connexion est trop lente. Réessayez plus tard.'],
  6: ['NETWORK', 'Problème de réseau. Vérifiez votre connexion puis réessayez.'],
  8: [
    'NO_RESUME',
    'Le serveur ne permet pas de reprendre ce téléchargement. Supprimez-le puis relancez-le.',
  ],
  9: ['DISK_FULL', 'Le disque est plein. Libérez de l’espace ou choisissez un autre dossier.'],
  13: ['FILE_EXISTS', 'Un fichier du même nom existe déjà dans ce dossier.'],
  15: [
    'FILE_ACCESS',
    'Le fichier partiel ne peut pas être ouvert. Vérifiez qu’il n’est pas utilisé par un autre programme.',
  ],
  16: ['FILE_ACCESS', 'Le fichier ne peut pas être créé. Vérifiez les droits sur le dossier.'],
  17: [
    'FILE_ACCESS',
    'Erreur d’écriture sur le disque. Vérifiez le disque ou choisissez un autre dossier.',
  ],
  18: ['FILE_ACCESS', 'Le dossier ne peut pas être créé. Choisissez un autre dossier.'],
  19: ['NETWORK', 'Adresse du serveur introuvable. Vérifiez le lien et votre connexion.'],
  22: ['SERVER', 'Le serveur a renvoyé une réponse invalide. Réessayez plus tard.'],
  23: ['SERVER', 'Trop de redirections. Le lien est peut-être expiré.'],
  24: [
    'AUTH',
    'Le serveur demande une authentification. Ce lien n’est pas accessible directement.',
  ],
  25: ['TORRENT', 'Le fichier torrent est invalide.'],
  26: ['TORRENT', 'Le fichier torrent est endommagé.'],
  27: ['TORRENT', 'Le lien magnet est invalide.'],
  29: ['SERVER', 'Le serveur est surchargé. Réessayez plus tard.'],
  32: ['CHECKSUM', 'Le fichier téléchargé est corrompu. Relancez le téléchargement.'],
};

export function downloadFailure(errorCode: string | undefined): { code: string; message: string } {
  const entry = MESSAGES[Number(errorCode)];
  return entry
    ? { code: entry[0], message: entry[1] }
    : {
        code: 'DOWNLOAD_FAILED',
        message: `Le téléchargement a échoué (code aria2 ${errorCode ?? 'inconnu'}).`,
      };
}
