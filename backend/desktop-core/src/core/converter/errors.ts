export interface ConversionFailure {
  code: string;
  message: string;
}

/** Erreurs connues de FFmpeg → message clair (§14). La première règle reconnue l'emporte. */
const RULES: { pattern: RegExp; failure: ConversionFailure }[] = [
  {
    pattern: /No space left|Errno 28|ENOSPC/i,
    failure: {
      code: 'DISK_FULL',
      message: 'Le disque est plein. Libérez de l’espace puis relancez.',
    },
  },
  {
    pattern: /Permission denied|Access is denied/i,
    failure: {
      code: 'PERMISSION',
      message: 'Le dossier de destination n’est pas accessible en écriture.',
    },
  },
  {
    pattern: /No such file or directory/i,
    failure: { code: 'NOT_FOUND', message: 'Le fichier d’origine n’existe plus.' },
  },
  {
    pattern:
      /Invalid data found|moov atom not found|could not find codec parameters|Invalid argument/i,
    failure: {
      code: 'INVALID',
      message: 'Ce fichier est endommagé ou n’est pas un média lisible.',
    },
  },
  {
    pattern:
      /Stream map '0:a:0' matches no streams|does not contain any stream|Output file .* does not contain/i,
    failure: { code: 'NO_AUDIO', message: 'Ce fichier ne contient pas d’audio à convertir.' },
  },
  {
    pattern: /Stream map '0:v:0' matches no streams/i,
    failure: { code: 'NO_VIDEO', message: 'Ce fichier ne contient pas de vidéo.' },
  },
];

const UNKNOWN: ConversionFailure = {
  code: 'FFMPEG',
  message: 'La conversion a échoué. Essayez un autre format ou une autre qualité.',
};

/** Dernières lignes d'erreur de FFmpeg → erreur affichable. */
export function conversionFailure(stderr: readonly string[]): ConversionFailure {
  const text = stderr.join('\n');
  return RULES.find((rule) => rule.pattern.test(text))?.failure ?? UNKNOWN;
}
