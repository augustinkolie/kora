import {
  MEDIA_PLAYLIST_MAX,
  MP3_BITRATE_KBPS,
  type CookieBrowser,
  type MediaChoice,
} from '@app/shared';
import { FORMAT_SORT } from './formats';

/** Préfixe des lignes de progression JSON de yt-dlp (`--progress-template`). */
export const PROGRESS_PREFIX = '[kora]';

/**
 * Nom du fichier : titre (150 octets au plus) et identifiant de la vidéo, pour que deux vidéos
 * de même titre (épisodes d'une playlist) ne se confondent jamais.
 */
const OUTPUT_TEMPLATE = '%(title).150B [%(id)s].%(ext)s';

/**
 * Options communes : aucune configuration de l'utilisateur lue, sortie stable et en UTF-8 ;
 * session du navigateur seulement si l'utilisateur l'a choisie ; Referer de la page qui intègre
 * le lecteur (lecteur tiers dans une `<iframe>`).
 */
function baseArgs(
  cacheDir: string,
  browser: CookieBrowser | null,
  referer: string | undefined,
): string[] {
  return [
    ...(browser ? ['--cookies-from-browser', browser] : []),
    ...(referer ? ['--add-header', `Referer:${referer}`] : []),
    '--ignore-config',
    '--no-warnings',
    '--encoding',
    'utf-8',
    '--cache-dir',
    cacheDir,
    '-S',
    FORMAT_SORT,
  ];
}

/**
 * Analyse (§7.2) : informations en JSON, playlists à plat (titres seulement, un seul appel),
 * un élément de plus que la limite pour savoir si la liste est tronquée.
 */
export function analyzeArgs(
  url: string,
  cacheDir: string,
  browser: CookieBrowser | null = null,
  referer?: string,
): string[] {
  return [
    ...baseArgs(cacheDir, browser, referer),
    '-J',
    '--flat-playlist',
    '--playlist-items',
    `:${MEDIA_PLAYLIST_MAX + 1}`,
    '--',
    url,
  ];
}

/**
 * Sélecteur de formats : meilleure vidéo jusqu'à la hauteur choisie + meilleur audio, fusionnés
 * en MP4 ; à défaut, la plus petite qualité disponible plutôt qu'une qualité supérieure.
 */
export function formatSelector(choice: MediaChoice): string[] {
  if (choice.kind === 'audio') {
    return choice.format === 'mp3'
      ? ['-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', `${MP3_BITRATE_KBPS}K`]
      : ['-f', 'ba[ext=m4a]/ba/b', '-x', '--audio-format', 'm4a'];
  }
  const selector =
    choice.height === null
      ? 'bv*+ba/b'
      : `bv*[height<=${choice.height}]+ba/b[height<=${choice.height}]/wv*+ba/w`;
  return ['-f', selector, '--merge-output-format', 'mp4'];
}

export interface DownloadArgsOptions {
  url: string;
  choice: MediaChoice;
  dir: string;
  cacheDir: string;
  aria2Path: string;
  /** Dossier contenant ffmpeg et ffprobe. */
  ffmpegDir: string;
  /** Fichier où yt-dlp écrit le chemin final (après fusion et conversion). */
  pathFile: string;
  /** Octets par seconde ; 0 = illimitée. */
  speedLimit: number;
  /** Navigateur dont la session est utilisée (`null` = aucun). */
  browser?: CookieBrowser | null;
  /**
   * Résultat de l'analyse (`-J`) enregistré : le site n'est pas interrogé une seconde fois,
   * les flux sont téléchargés directement.
   */
  infoJson?: string;
  /** Page qui intègre le lecteur, quand la vidéo vient d'un lecteur tiers. */
  referer?: string;
}

/**
 * Téléchargement d'une vidéo (§7.2) : flux HTTP par aria2 (segments, reprise), fragments
 * DASH / HLS par yt-dlp, fusion et conversion par FFmpeg. Une seule vidéo par tâche, même si le
 * lien désigne une playlist.
 */
export function downloadArgs(options: DownloadArgsOptions): string[] {
  const aria2 = [
    '--summary-interval=1',
    '--console-log-level=warn',
    '--max-connection-per-server=8',
    '--split=8',
    '--min-split-size=1M',
    '--file-allocation=none',
    '--auto-save-interval=1',
    ...(options.speedLimit > 0 ? [`--max-overall-download-limit=${options.speedLimit}`] : []),
  ];
  return [
    ...baseArgs(options.cacheDir, options.browser ?? null, options.referer),
    '--newline',
    '--no-playlist',
    '--max-downloads',
    '1',
    '--no-mtime',
    ...formatSelector(options.choice),
    '--ffmpeg-location',
    options.ffmpegDir,
    '-P',
    options.dir,
    '-o',
    OUTPUT_TEMPLATE,
    '--downloader',
    options.aria2Path,
    '--downloader',
    'dash,m3u8:native',
    '--downloader-args',
    `aria2c:${aria2.join(' ')}`,
    '--progress-template',
    `download:${PROGRESS_PREFIX} %(progress)j`,
    '--print-to-file',
    'after_move:filepath',
    options.pathFile,
    ...(options.speedLimit > 0 ? ['--limit-rate', String(options.speedLimit)] : []),
    ...(options.infoJson ? ['--load-info-json', options.infoJson] : ['--', options.url]),
  ];
}

/** Code de sortie de yt-dlp quand `--max-downloads` est atteint : la vidéo est bien téléchargée. */
export const EXIT_MAX_DOWNLOADS = 101;
