// Progression des tâches Médias sur de vraies sorties de yt-dlp (avec aria2 externe et FFmpeg).
import type { JobProgress } from '@app/shared';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatSelector } from '../src/core/media/args';
import { mediaFailure } from '../src/core/media/errors';
import { MediaProgressParser } from '../src/core/media/progress';
import { createLineSplitter } from '../src/core/process';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', 'yt-dlp', name), 'utf8');

/** Lignes telles que le ProcessRunner les découpe (`\r` compris). */
function feed(text: string, parser: MediaProgressParser): JobProgress[] {
  const updates: JobProgress[] = [];
  const splitter = createLineSplitter((line) => {
    const progress = parser.parse(line);
    if (progress) updates.push(progress);
  });
  splitter.push(text);
  splitter.flush();
  return updates;
}

describe('MediaProgressParser', () => {
  it('vidéo + audio séparés (réel) : deux fichiers, puis fusion', () => {
    const destinations: string[][] = [];
    const parser = new MediaProgressParser((paths) => destinations.push([...paths]));
    const updates = feed(fixture('merge.win64.stdout.txt'), parser);
    const ratios = updates.map((update) => update.ratio);
    // Jamais de retour en arrière, fusion à 95 %.
    expect(ratios).toEqual([...ratios].sort((a, b) => a - b));
    expect(ratios.at(-1)).toBe(0.95);
    // Vidéo terminée = moitié de la partie téléchargement.
    expect(ratios).toContain(0.475);
    expect(updates.at(-1)).toMatchObject({ bytesDone: 347_244 + 49_992, bytesTotal: 397_236 });
    expect(destinations.at(-1)?.map((path) => path.split('\\').at(-1))).toEqual([
      'clip [clip].fv720.mp4',
      'clip [clip].fa.m4a',
    ]);
  });

  it('résumés d’aria2 (réel) : octets, vitesse et temps restant', () => {
    const updates = feed(fixture('aria2-progress.win64.stdout.txt'), new MediaProgressParser());
    const running = updates.filter((update) => update.speed);
    expect(running.length).toBeGreaterThanOrEqual(4);
    expect(running[0]).toMatchObject({
      bytesTotal: 6 * 1024 * 1024,
      speed: Math.round(1.6 * 1024 * 1024),
      eta: 2,
    });
    expect(running[0]?.ratio).toBeCloseTo(0.95 * (1.7 / 6), 2);
    expect(updates.at(-1)).toMatchObject({ ratio: 0.95, bytesDone: 6_291_456 });
  });

  it('MP3 (réel) : conversion après le téléchargement', () => {
    const updates = feed(fixture('mp3.win64.stdout.txt'), new MediaProgressParser());
    expect(updates.at(-1)?.ratio).toBe(0.95);
  });

  it('fragments DASH / HLS : lignes JSON du téléchargeur de yt-dlp', () => {
    const parser = new MediaProgressParser();
    parser.parse('[info] abc: Downloading 1 format(s): 22');
    parser.parse('[download] Destination: C:\\v\\a.mp4');
    const update = parser.parse(
      '[kora] {"status": "downloading", "downloaded_bytes": 2500, "total_bytes_estimate": 10000, "speed": 500.5, "eta": 15, "fragment_index": 3}',
    );
    expect(update).toEqual({
      ratio: 0.95 * 0.25,
      bytesDone: 2500,
      bytesTotal: 10000,
      speed: 500.5,
      eta: 15,
    });
    expect(parser.parse('[kora] pas du json')).toBeUndefined();
    expect(parser.parse('[youtube] abc: Downloading webpage')).toBeUndefined();
  });
});

describe('formatSelector', () => {
  it('vidéo jusqu’à 720p, fusion en MP4, jamais une qualité supérieure', () => {
    expect(formatSelector({ kind: 'video', height: 720 })).toEqual([
      '-f',
      'bv*[height<=720]+ba/b[height<=720]/wv*+ba/w',
      '--merge-output-format',
      'mp4',
    ]);
  });

  it('audio seulement : MP3 192 kbit/s ou M4A', () => {
    expect(formatSelector({ kind: 'audio', format: 'mp3' })).toContain('192K');
    expect(formatSelector({ kind: 'audio', format: 'm4a' })).toEqual([
      '-f',
      'ba[ext=m4a]/ba/b',
      '-x',
      '--audio-format',
      'm4a',
    ]);
  });
});

describe('mediaFailure', () => {
  it('erreurs réelles → messages clairs', () => {
    const lines = (name: string) => fixture(name).split(/\r?\n/).filter(Boolean);
    expect(mediaFailure(lines('youtube-bot.stderr.txt'))).toMatchObject({ code: 'BOT_CHECK' });
    expect(mediaFailure(lines('vimeo-timeout.stderr.txt'))).toMatchObject({
      code: 'NETWORK',
      ipcCode: 'NETWORK',
    });
    expect(mediaFailure(lines('dailymotion-not-found.stderr.txt'))).toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('lien non pris en charge, erreur inconnue', () => {
    expect(mediaFailure(['ERROR: Unsupported URL: https://exemple.invalid/']).message).toContain(
      'pas pris en charge',
    );
    expect(mediaFailure(['ERROR: quelque chose d’inattendu'])).toMatchObject({ code: 'UNKNOWN' });
  });
});
