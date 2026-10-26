import type { MediaProbe } from '@app/shared';
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { runProcess } from '../process';

/** Champs de `ffprobe -print_format json -show_format -show_streams` utilisés ici. */
interface FfprobeOutput {
  streams?: {
    codec_type?: string;
    codec_name?: string;
    width?: number;
    height?: number;
    channels?: number;
    sample_rate?: string;
    disposition?: { attached_pic?: number };
  }[];
  format?: { duration?: string; size?: string };
}

/** Arguments de `ffprobe` : sortie JSON, aucune autre ligne. */
export function probeArgs(path: string): string[] {
  return ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', '--', path];
}

const toNumber = (value: string | undefined) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

/**
 * Sortie de `ffprobe` → description affichée (§7.3). Une pochette d'album (image jointe à un MP3)
 * n'est pas une vidéo.
 */
export function parseProbe(path: string, size: number, json: string): MediaProbe {
  const data = JSON.parse(json) as FfprobeOutput;
  const streams = data.streams ?? [];
  const video = streams.find(
    (stream) => stream.codec_type === 'video' && !stream.disposition?.attached_pic,
  );
  const audio = streams.find((stream) => stream.codec_type === 'audio');
  const probe: MediaProbe = {
    path,
    name: basename(path),
    size: toNumber(data.format?.size) ?? size,
    duration: toNumber(data.format?.duration),
    video:
      video && video.width && video.height
        ? { codec: video.codec_name ?? '?', width: video.width, height: video.height }
        : null,
    audio: audio
      ? {
          codec: audio.codec_name ?? '?',
          channels: audio.channels ?? null,
          sampleRate: toNumber(audio.sample_rate),
        }
      : null,
  };
  if (!probe.video && !probe.audio) {
    probe.error = 'Ce fichier ne contient ni vidéo ni audio.';
  }
  return probe;
}

/** Fichier illisible par `ffprobe`. */
export function unreadableProbe(path: string, size: number, error: string): MediaProbe {
  return { path, name: basename(path), size, duration: null, video: null, audio: null, error };
}

/** Lit un fichier avec `ffprobe` ; fichier absent ou illisible → description avec `error`. */
export async function probeFile(ffprobe: string, path: string): Promise<MediaProbe> {
  let size = 0;
  try {
    const info = await stat(path);
    if (!info.isFile()) return unreadableProbe(path, 0, 'Ce n’est pas un fichier.');
    size = info.size;
  } catch {
    return unreadableProbe(path, 0, 'Ce fichier n’existe plus.');
  }
  const stdout: string[] = [];
  const result = await runProcess(ffprobe, probeArgs(path), {
    onLine: (line, stream) => {
      if (stream === 'stdout') stdout.push(line);
    },
  });
  try {
    if (result.code !== 0) throw new Error(`ffprobe ${result.code}`);
    return parseProbe(path, size, stdout.join('\n'));
  } catch {
    return unreadableProbe(path, size, 'Ce fichier n’est pas un média lisible.');
  }
}
