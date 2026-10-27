// Outils et médias de test du module Médias : yt-dlp et FFmpeg réels (`.cache/tools`, voir
// scripts/fetch-test-tools.mjs), vidéo et audio générés par FFmpeg, servis en DASH et en RSS.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, type TestServer, type TestServerOptions } from './server';

const root = join(__dirname, '..', '..', '..', '..');
const toolsDir = join(root, '.cache', 'tools');
const mediaDir = join(root, '.cache', 'test-media');

/** Chemin d'un exécutable installé par `fetch-test-tools.mjs`. */
export function testTool(name: 'yt-dlp' | 'ffmpeg', executable: string = name): string {
  const record = join(toolsDir, name, 'installed.json');
  if (!existsSync(record)) {
    throw new Error(`${name} absent : lancez « node scripts/fetch-test-tools.mjs ».`);
  }
  const { version, files } = JSON.parse(readFileSync(record, 'utf8')) as {
    version: string;
    files: Record<string, string>;
  };
  const file = files[executable];
  if (!file) throw new Error(`${executable} absent de ${name}`);
  return join(toolsDir, name, version, file);
}

/** Dossier des outils de test, au format `bin/<nom>/<version>/` du BinaryManager. */
export const testToolsDir = toolsDir;

interface Clip {
  name: string;
  args: string[];
}

/** Vidéos sans son (720p, 360p) et piste audio séparée, comme les sites qui séparent les flux. */
const CLIPS: Clip[] = [
  {
    name: 'v720.mp4',
    args: [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=1280x720:rate=25',
      '-t',
      '4',
      '-c:v',
      'libopenh264',
      '-b:v',
      '600k',
      '-an',
    ],
  },
  {
    name: 'v360.mp4',
    args: [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=25',
      '-t',
      '4',
      '-c:v',
      'libopenh264',
      '-b:v',
      '250k',
      '-an',
    ],
  },
  {
    name: 'a.m4a',
    args: ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:a', 'aac', '-b:a', '96k'],
  },
  // Vidéos avec son pour le module Conversion : courte, et longue (10 min, petite définition)
  // pour avoir le temps d'annuler pendant la conversion.
  {
    name: 'av-short.mp4',
    args: [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=25',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=330',
      '-t',
      '6',
      '-c:v',
      'libopenh264',
      '-b:v',
      '500k',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-shortest',
    ],
  },
  {
    name: 'av-long.mp4',
    args: [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=160x90:rate=10',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=220',
      '-t',
      '600',
      '-c:v',
      'libopenh264',
      '-b:v',
      '60k',
      '-c:a',
      'aac',
      '-b:a',
      '64k',
      '-shortest',
    ],
  },
  // Découpage : vidéo d'1 h (image clé toutes les 5 s, comme une vraie vidéo) et MP3 de 10 min
  // au volume variable (forme d'onde lisible).
  {
    name: 'hour.mp4',
    args: [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=160x90:rate=10',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=200',
      '-t',
      '3600',
      '-c:v',
      'libopenh264',
      '-b:v',
      '30k',
      '-g',
      '50',
      '-c:a',
      'aac',
      '-b:a',
      '32k',
      '-shortest',
    ],
  },
  {
    name: 'ten-min.mp3',
    args: [
      '-f',
      'lavfi',
      '-i',
      'aevalsrc=0.9*sin(2*PI*440*t)*abs(sin(2*PI*t/120)):s=44100:d=600',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
    ],
  },
  // 20 s : le temps de mettre en pause pendant le téléchargement.
  {
    name: 'long720.mp4',
    args: [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=1280x720:rate=25',
      '-t',
      '20',
      '-c:v',
      'libopenh264',
      '-b:v',
      '800k',
      '-an',
    ],
  },
];

/** Génère (une fois, en cache) les médias de test avec le vrai FFmpeg. */
/** Chemin d'un média de test généré (voir `testMedia`). */
export function testMediaPath(name: string): string {
  testMedia();
  return join(mediaDir, name);
}

export function testMedia(): Record<string, Buffer> {
  mkdirSync(mediaDir, { recursive: true });
  const ffmpeg = testTool('ffmpeg');
  const files: Record<string, Buffer> = {};
  for (const clip of CLIPS) {
    const path = join(mediaDir, clip.name);
    if (!existsSync(path)) {
      const temporary = join(mediaDir, `tmp-${clip.name}`);
      const result = spawnSync(ffmpeg, [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        ...clip.args,
        temporary,
      ]);
      if (result.status !== 0)
        throw new Error(`génération de ${clip.name} impossible : ${String(result.stderr)}`);
      renameSync(temporary, path);
    }
    files[clip.name] = readFileSync(path);
  }
  return files;
}

function mpd(video: string[], duration: number): string {
  const representations = video
    .map((name) => {
      const height = name.includes('360') ? 360 : 720;
      const width = height === 360 ? 640 : 1280;
      return `<Representation id="v${height}" codecs="avc1.42c01f" width="${width}" height="${height}" frameRate="25" bandwidth="${height * 1000}"><BaseURL>${name}</BaseURL></Representation>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT${duration}S" minBufferTime="PT1S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011">
  <Period>
    <AdaptationSet mimeType="video/mp4" contentType="video">${representations}</AdaptationSet>
    <AdaptationSet mimeType="audio/mp4" contentType="audio"><Representation id="a" codecs="mp4a.40.2" audioSamplingRate="44100" bandwidth="99984"><BaseURL>a.m4a</BaseURL></Representation></AdaptationSet>
  </Period>
</MPD>`;
}

/**
 * Serveur local : `/clip.mpd` (vidéo 720p et 360p sans son + audio séparé), `/long.mpd`
 * (20 s, pour la pause), `/podcast.rss` (playlist de 10 épisodes audio), `/regarder.html` (page
 * d'un site vidéo qui lit `/clip.mpd`, pour l'extension navigateur).
 */
export { mpd as dashManifest };

export async function startMediaServer(
  options: Pick<TestServerOptions, 'chunkSize' | 'chunkDelayMs'> = {},
): Promise<TestServer & { files: Record<string, Buffer> }> {
  const media = testMedia();
  const audio = media['a.m4a'] as Buffer;
  const files: Record<string, Buffer> = {
    ...Object.fromEntries(Object.entries(media).map(([name, data]) => [`/${name}`, data])),
    '/clip.mpd': Buffer.from(mpd(['v720.mp4', 'v360.mp4'], 4)),
    '/long.mpd': Buffer.from(mpd(['long720.mp4'], 20)),
    '/regarder.html': Buffer.from(
      '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Clip de démonstration</title></head>' +
        '<body><h1>Clip de démonstration</h1><video controls width="640" height="360" src="/clip.mpd"></video>' +
        '<p><a href="/v360.mp4">Version légère (MP4)</a></p></body></html>',
    ),
  };
  const server = await startTestServer({
    files,
    fallback: (path) =>
      /^\/ep-\d+\.m4a$/.test(path)
        ? { size: audio.length, read: (start, end) => audio.subarray(start, end) }
        : undefined,
    contentTypes: {
      '/clip.mpd': 'application/dash+xml',
      '/long.mpd': 'application/dash+xml',
      '/podcast.rss': 'application/rss+xml',
      '/regarder.html': 'text/html; charset=utf-8',
    },
    ...options,
  });
  const base = server.url('');
  const items = Array.from(
    { length: 10 },
    (_, index) =>
      `<item><title>Épisode ${index + 1}</title><guid>ep-${index + 1}</guid><enclosure url="${base}/ep-${index + 1}.m4a" type="audio/mp4" length="${audio.length}"/></item>`,
  ).join('');
  files['/podcast.rss'] = Buffer.from(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Podcast de test</title><link>${base}/</link>${items}</channel></rss>`,
  );
  // Contenus modifiables par un test (ex. flux déplacés après l'analyse).
  return Object.assign(server, { files });
}
