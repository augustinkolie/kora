import {
  MEDIA_PLAYLIST_MAX,
  MP3_BITRATE_KBPS,
  type AudioOption,
  type MediaAnalysis,
  type PlaylistEntry,
  type VideoOption,
} from '@app/shared';

/** Champs d'un format de `yt-dlp -J` utilisés ici (tous facultatifs selon le site). */
export interface YtFormat {
  format_id?: string;
  ext?: string;
  vcodec?: string | null;
  acodec?: string | null;
  height?: number | null;
  fps?: number | null;
  /** kbit/s. */
  tbr?: number | null;
  abr?: number | null;
  filesize?: number | null;
  filesize_approx?: number | null;
  protocol?: string;
  url?: string;
  http_headers?: Record<string, string>;
  format_note?: string;
}

export interface YtInfo extends YtFormat {
  _type?: string;
  id?: string;
  title?: string;
  extractor_key?: string;
  extractor?: string;
  webpage_url?: string;
  duration?: number | null;
  uploader?: string | null;
  channel?: string | null;
  formats?: YtFormat[];
  entries?: (YtInfo | null)[];
  playlist_count?: number | null;
}

/**
 * Tri des formats, identique à l'analyse et au téléchargement : définition d'abord, puis à
 * définition égale vidéo H.264 et son AAC dans du MP4 / M4A — lisibles partout (Lecteur Windows,
 * téléphones, téléviseurs) sans réencodage. Sans ce tri, YouTube donne de l'AV1 ou du VP9, que le
 * Lecteur multimédia de Windows ne lit pas sans extension (voir DECISIONS).
 */
export const FORMAT_SORT = 'res,vcodec:h264,acodec:aac,ext:mp4:m4a';

const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wav', 'flac']);

const isNone = (codec: string | null | undefined) => codec === 'none';

function isAudioOnly(format: YtFormat): boolean {
  if (isNone(format.acodec)) return false;
  if (isNone(format.vcodec)) return true;
  return !format.vcodec && !format.height && AUDIO_EXTENSIONS.has(format.ext ?? '');
}

function isVideo(format: YtFormat): boolean {
  return !isNone(format.vcodec) && !isAudioOnly(format);
}

/** Planches de miniatures et autres pseudo-formats sans média. */
function isMedia(format: YtFormat): boolean {
  if (format.protocol === 'mhtml' || format.ext === 'mhtml') return false;
  if (format.format_note === 'storyboard') return false;
  return !(isNone(format.vcodec) && isNone(format.acodec));
}

/** Formats de l'analyse, dans l'ordre de yt-dlp (du moins bon au meilleur selon `FORMAT_SORT`). */
function formatsOf(info: YtInfo): YtFormat[] {
  const formats = info.formats ?? (info.url ? [info] : []);
  return formats.filter(isMedia);
}

const formatKey = (format: YtFormat) => format.format_id ?? format.url ?? '';

/**
 * Taille d'un format : exacte, approchée par le site, ou débit × durée. `sizes` complète les
 * formats sans taille (longueur annoncée par le serveur, voir `formatsWithoutSize`).
 */
function sizeOf(
  format: YtFormat,
  duration: number | null,
  sizes: ReadonlyMap<string, number>,
): number | null {
  const size = format.filesize ?? format.filesize_approx ?? sizes.get(formatKey(format));
  if (size) return Math.round(size);
  if (format.tbr && duration) return Math.round(((format.tbr * 1000) / 8) * duration);
  return null;
}

function sumSizes(sizes: (number | null)[]): number | null {
  return sizes.every((size) => size !== null)
    ? sizes.reduce<number>((total, size) => total + (size ?? 0), 0)
    : null;
}

interface Plan {
  video: { option: Omit<VideoOption, 'size'>; parts: YtFormat[] }[];
  /** Meilleur audio seul (fusionné avec une vidéo sans son), et meilleur audio M4A. */
  bestAudio: YtFormat | undefined;
  bestM4a: YtFormat | undefined;
  /** Source de l'audio quand le site n'a aucun format audio seul (extraction du son). */
  fallback: YtFormat | undefined;
}

/** Ce que yt-dlp téléchargera pour chaque qualité (même sélecteur que `formatSelector`). */
function plan(info: YtInfo): Plan {
  const formats = formatsOf(info);
  const audios = formats.filter(isAudioOnly);
  const bestAudio = audios.at(-1);
  // Sans audio séparé, une vidéo muette ne peut pas être complétée : le sélecteur passe à la
  // meilleure vidéo avec son (`b[height<=…]`). Les vidéos muettes ne restent que s'il n'y a rien d'autre.
  const allVideos = formats.filter(isVideo);
  const withSound = allVideos.filter((format) => !isNone(format.acodec));
  const videos = bestAudio || withSound.length === 0 ? allVideos : withSound;
  const bestM4a = audios.filter((format) => format.ext === 'm4a').at(-1);

  const heights = [
    ...new Set(videos.map((format) => format.height).filter((height) => !!height)),
  ] as number[];
  heights.sort((a, b) => b - a);
  const choices: { height: number | null; format: YtFormat }[] = heights.map((height) => ({
    height,
    format: videos.filter((format) => format.height === height).at(-1) as YtFormat,
  }));
  const best = videos.at(-1);
  if (choices.length === 0 && best) choices.push({ height: null, format: best });

  return {
    video: choices.map(({ height, format }) => {
      const merged = isNone(format.acodec) && bestAudio !== undefined;
      return {
        option: {
          height,
          ext: merged ? 'mp4' : (format.ext ?? 'mp4'),
          ...(format.fps ? { fps: format.fps } : {}),
        },
        parts: merged && bestAudio ? [format, bestAudio] : [format],
      };
    }),
    bestAudio,
    bestM4a,
    fallback: best,
  };
}

/**
 * Formats retenus dont ni le site ni le débit ne donnent la taille, téléchargeables en HTTP :
 * leur taille est demandée au serveur (requête `HEAD`) avant d'afficher les qualités.
 */
export function formatsWithoutSize(info: YtInfo): YtFormat[] {
  if (info._type === 'playlist') return [];
  const { video, bestAudio, bestM4a } = plan(info);
  const used = new Map<string, YtFormat>();
  for (const format of [...video.flatMap((entry) => entry.parts), bestAudio, bestM4a]) {
    if (format) used.set(formatKey(format), format);
  }
  return [...used.values()].filter(
    (format) =>
      sizeOf(format, info.duration ?? null, new Map()) === null &&
      !!format.url &&
      (format.protocol === 'http' || format.protocol === 'https'),
  );
}

const isHttp = (value: string | undefined): value is string =>
  !!value && /^https?:\/\//i.test(value);

function playlistEntries(info: YtInfo): PlaylistEntry[] {
  const entries: PlaylistEntry[] = [];
  for (const entry of info.entries ?? []) {
    if (!entry) continue;
    const url = isHttp(entry.url) ? entry.url : entry.webpage_url;
    if (!isHttp(url)) continue;
    entries.push({
      url,
      title: entry.title?.trim() || entry.id || url,
      duration: entry.duration ?? null,
    });
  }
  return entries;
}

/**
 * Sortie de `yt-dlp -J --flat-playlist` → analyse affichée (§7.2) : qualités vidéo avec leur
 * taille (vidéo + audio quand le site les sépare), audio seul MP3 / M4A, ou éléments d'une playlist.
 */
export function normalizeInfo(
  info: YtInfo,
  url: string,
  sizes: ReadonlyMap<string, number> = new Map(),
): MediaAnalysis {
  const site = info.extractor_key ?? info.extractor ?? new URL(url).hostname;
  const title = info.title?.trim() || info.id || url;

  if (info._type === 'playlist') {
    const all = playlistEntries(info);
    return {
      kind: 'playlist',
      url,
      title,
      site,
      entries: all.slice(0, MEDIA_PLAYLIST_MAX),
      truncated: all.length > MEDIA_PLAYLIST_MAX,
    };
  }

  const duration = info.duration ?? null;
  const { video, bestAudio, bestM4a, fallback } = plan(info);
  const size = (format: YtFormat | undefined) => (format ? sizeOf(format, duration, sizes) : null);

  // MP3 réencodé à débit fixe ; M4A copié (ou converti) depuis le meilleur audio.
  const audioSource = bestAudio ?? fallback;
  const audio: AudioOption[] = audioSource
    ? [
        {
          format: 'mp3',
          size: duration ? Math.round(((MP3_BITRATE_KBPS * 1000) / 8) * duration) : null,
        },
        {
          format: 'm4a',
          size:
            bestM4a || bestAudio
              ? size(bestM4a ?? bestAudio)
              : fallback?.abr && duration
                ? Math.round(((fallback.abr * 1000) / 8) * duration)
                : null,
        },
      ]
    : [];

  return {
    kind: 'video',
    url,
    title,
    site,
    uploader: info.uploader ?? info.channel ?? null,
    duration,
    video: video.map(({ option, parts }) => ({
      ...option,
      size: sumSizes(parts.map((part) => size(part))),
    })),
    audio,
  };
}

export { formatKey };
