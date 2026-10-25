// Conversion : progression, sonde, arguments, erreurs et préréglages, sur de vraies sorties de
// FFmpeg 8.1.3 / ffprobe.
import { estimateSize, outputHeight, videoKbps, type JobProgress } from '@app/shared';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { conversionArgs } from '../src/core/converter/args';
import { conversionFailure } from '../src/core/converter/errors';
import { parseProbe } from '../src/core/converter/probe';
import { FfmpegProgressParser } from '../src/core/converter/progress';
import { uniqueOutputPath } from '../src/core/converter/service';
import { GrantedFiles } from '../src/core/jobs/granted-files';
import { createLineSplitter } from '../src/core/process';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

function feed(text: string, duration: number): JobProgress[] {
  const parser = new FfmpegProgressParser(duration);
  const updates: JobProgress[] = [];
  const splitter = createLineSplitter((line) => {
    const progress = parser.parse(line);
    if (progress) updates.push(progress);
  });
  splitter.push(text);
  splitter.flush();
  return updates;
}

describe('FfmpegProgressParser', () => {
  it('vidéo (réel) : temps produit ramené à la durée, temps restant d’après la vitesse', () => {
    const updates = feed(fixture('ffmpeg-progress.win64.txt'), 12);
    expect(updates[0]).toMatchObject({ bytesDone: 262_192, eta: 1 });
    expect(updates[0]?.ratio).toBeCloseTo(3.52 / 12, 5);
    const ratios = updates.map((update) => update.ratio);
    expect(ratios).toEqual([...ratios].sort((a, b) => a - b));
    expect(updates.at(-1)).toMatchObject({ ratio: 1 });
    expect(updates.at(-1)?.bytesTotal).toBe(updates.at(-1)?.bytesDone);
  });

  it('MP3 (réel, « speed=  41x ») : fin à 100 %', () => {
    const updates = feed(fixture('ffmpeg-progress-mp3.win64.txt'), 20);
    expect(updates.at(-1)).toEqual({ ratio: 1, bytesDone: 482_263, bytesTotal: 482_263 });
  });

  it('durée inconnue : 0 % jusqu’à la fin, jamais de valeur inventée', () => {
    const parser = new FfmpegProgressParser(null);
    parser.parse('out_time_us=5000000');
    expect(parser.parse('progress=continue')).toEqual({ ratio: 0, bytesDone: 0 });
    expect(parser.parse('out_time_us=N/A')).toBeUndefined();
  });
});

describe('parseProbe', () => {
  it('ffprobe (réel) : durée, vidéo 720p H.264, audio AAC', () => {
    const probe = parseProbe('C:\\v\\src.mp4', 1, fixture('ffprobe-video.win64.json'));
    expect(probe).toMatchObject({
      name: 'src.mp4',
      size: 3_090_818,
      duration: 12,
      video: { codec: 'h264', width: 1280, height: 720 },
      audio: { codec: 'aac', channels: 1, sampleRate: 44_100 },
    });
    expect(probe.error).toBeUndefined();
  });

  it('pochette d’un MP3 : pas une vidéo', () => {
    const probe = parseProbe(
      '/m/a.mp3',
      10,
      JSON.stringify({
        streams: [
          { codec_type: 'audio', codec_name: 'mp3', channels: 2, sample_rate: '44100' },
          {
            codec_type: 'video',
            codec_name: 'mjpeg',
            width: 500,
            height: 500,
            disposition: { attached_pic: 1 },
          },
        ],
        format: { duration: '180.5' },
      }),
    );
    expect(probe.video).toBeNull();
    expect(probe.audio?.codec).toBe('mp3');
  });
});

describe('conversionArgs', () => {
  const base = { source: '/v/in.mov', output: '/v/in.mp4.part', sourceHeight: 1080, modest: false };

  it('MP4 « Légère » : 480p au plus, H.264 700 kbit/s, AAC 96 kbit/s, lecture rapide', () => {
    const args = conversionArgs({ ...base, format: 'mp4', quality: 'light' });
    expect(args).toEqual(
      expect.arrayContaining([
        '-vf',
        'scale=-2:trunc(min(ih\\,480)/2)*2',
        'libopenh264',
        '700k',
        '96k',
      ]),
    );
    expect(args.slice(-3)).toEqual(['-f', 'mp4', '/v/in.mp4.part']);
    expect(args.indexOf('-i') + 1).toBe(args.indexOf('/v/in.mov'));
    expect(args).toContain('+faststart');
  });

  it('MP3 « Élevée » : audio seul, 320 kbit/s ; PC modeste : 2 fils', () => {
    const args = conversionArgs({ ...base, format: 'mp3', quality: 'high', modest: true });
    expect(args).toEqual(expect.arrayContaining(['-vn', 'libmp3lame', '320k', '-threads', '2']));
    expect(args).not.toContain('-vf');
  });

  it('FLAC et WAV : sans débit ; M4A : conteneur ipod', () => {
    expect(conversionArgs({ ...base, format: 'flac', quality: 'light' })).not.toContain('-b:a');
    expect(conversionArgs({ ...base, format: 'm4a', quality: 'medium' })).toEqual(
      expect.arrayContaining(['-f', 'ipod', '160k']),
    );
  });
});

describe('préréglages', () => {
  it('hauteur paire et plafonnée, débit selon la hauteur', () => {
    expect(outputHeight(1080, 'medium')).toBe(720);
    expect(outputHeight(361, 'high')).toBe(360);
    expect(videoKbps('light', 360)).toBe(450);
  });

  it('taille estimée : débit × durée ; inconnue sans durée', () => {
    const source = { duration: 60, height: 720, hasAudio: true };
    // (3 000 vidéo + 256 AAC) kbit/s × 60 s
    expect(estimateSize(source, 'mp4', 'high')).toBe(Math.round((3256 * 1000 * 60) / 8));
    expect(estimateSize(source, 'mp3', 'medium')).toBe(Math.round((192 * 1000 * 60) / 8));
    expect(estimateSize({ ...source, duration: null }, 'mp3', 'medium')).toBeNull();
  });
});

describe('conversionFailure', () => {
  it('erreurs de FFmpeg → messages clairs', () => {
    expect(conversionFailure(['/v/x.mp4: Invalid data found when processing input']).code).toBe(
      'INVALID',
    );
    expect(
      conversionFailure(['[out#0/mp3] Error opening output: No space left on device']).code,
    ).toBe('DISK_FULL');
    expect(conversionFailure(['quelque chose d’inattendu']).code).toBe('FFMPEG');
  });
});

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe('fichiers', () => {
  it('nom de sortie libre : jamais d’écrasement ni le fichier d’origine', () => {
    dir = mkdtempSync(join(tmpdir(), 'unique-'));
    const source = join(dir, 'clip.mp4');
    writeFileSync(source, 'x');
    expect(uniqueOutputPath(dir, source, 'mp3')).toBe(join(dir, 'clip.mp3'));
    expect(uniqueOutputPath(dir, source, 'mp4')).toBe(join(dir, 'clip (1).mp4'));
    writeFileSync(join(dir, 'clip (1).mp4.part'), 'x');
    expect(uniqueOutputPath(dir, source, 'mp4')).toBe(join(dir, 'clip (2).mp4'));
  });

  it('fichiers accordés : déposés et existants seulement', async () => {
    dir = mkdtempSync(join(tmpdir(), 'granted-'));
    const file = join(dir, 'a.mp4');
    writeFileSync(file, 'x');
    mkdirSync(join(dir, 'dossier'));
    const grants = new GrantedFiles();
    const paths = await grants.grantDropped([
      file,
      file,
      join(dir, 'absent.mp4'),
      join(dir, 'dossier'),
      'relatif.mp4',
      '',
    ]);
    expect(paths).toEqual([file]);
    expect(grants.has(file)).toBe(true);
    expect(grants.has(join(dir, 'autre.mp4'))).toBe(false);
  });
});
