// Découpage : plages du lecteur, adresses opaques, forme d'onde, arguments et noms de fichiers.
import { brand, type MediaProbe } from '@app/shared';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fastTrimArgs, trimBaseName, trimOutput } from '../src/core/trimmer/args';
import { mediaType, parseRange } from '../src/core/trimmer/range';
import { MediaRegistry } from '../src/core/trimmer/registry';
import { thumbnailArgs, thumbnailTimes } from '../src/core/trimmer/service';
import { PeakAccumulator } from '../src/core/trimmer/waveform';

describe('parseRange', () => {
  it('plages du lecteur', () => {
    expect(parseRange(null, 1000)).toBeNull();
    expect(parseRange('bytes=0-', 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRange('bytes=100-199', 1000)).toEqual({ start: 100, end: 199 });
    expect(parseRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=-200', 1000)).toEqual({ start: 800, end: 999 });
  });

  it('plages impossibles refusées', () => {
    for (const header of [
      'bytes=1000-',
      'bytes=5-2',
      'bytes=-',
      'octets=0-1',
      'bytes=0-1,5-6',
      'bytes=-0',
    ]) {
      expect(parseRange(header, 1000), header).toBe('invalid');
    }
  });

  it('types MIME', () => {
    expect(mediaType('C:\\v\\a.MP4')).toBe('video/mp4');
    expect(mediaType('/a/b.flac')).toBe('audio/flac');
    expect(mediaType('/a/b.xyz')).toBe('application/octet-stream');
  });
});

describe('MediaRegistry', () => {
  it('adresses opaques : seul ce qui a été délivré est lisible', () => {
    const registry = new MediaRegistry();
    const file = join('/videos', 'clip.mp4');
    const url = registry.fileUrl(file);
    expect(url).toMatch(new RegExp(`^${brand.mediaScheme}://media/[0-9a-f]{32}$`));
    expect(url).not.toContain('clip');
    expect(registry.fileUrl(file)).toBe(url);
    expect(registry.resolve(url)).toBe(file);
    const thumbs = registry.thumbnailUrl('/cache/x', 7);
    expect(registry.resolve(thumbs)).toBe(join('/cache/x', 'thumb-7.jpg'));
  });

  it('adresses forgées refusées', () => {
    const registry = new MediaRegistry();
    const url = registry.fileUrl('/videos/clip.mp4');
    const token = url.split('/').at(-1) ?? '';
    for (const forged of [
      `${brand.mediaScheme}://media/${'0'.repeat(32)}`,
      `${brand.mediaScheme}://media/..%2F..%2Fsecret`,
      `${brand.mediaScheme}://media/${token}/extra`,
      `${brand.mediaScheme}://media/${token}?x=1`,
      `${brand.mediaScheme}://thumbs/${token}/1`,
      `${brand.mediaScheme}://other/${token}`,
      `file:///videos/clip.mp4`,
      'pas une adresse',
    ]) {
      expect(registry.resolve(forged), forged).toBeUndefined();
    }
  });
});

describe('PeakAccumulator', () => {
  it('pics par blocs, échantillons coupés entre deux morceaux, normalisation', () => {
    const samples = Int16Array.from([100, -200, 50, 0, 1000, -3000, 10, 20]);
    const bytes = Buffer.from(samples.buffer);
    const accumulator = new PeakAccumulator(2);
    // Morceaux de taille impaire : un échantillon coupé en deux.
    accumulator.push(bytes.subarray(0, 5));
    accumulator.push(bytes.subarray(5));
    expect(accumulator.finish(10)).toEqual([0.067, 0.017, 1, 0.007]);
  });

  it('réduction au nombre de pics demandé', () => {
    const accumulator = new PeakAccumulator(1);
    accumulator.push(Buffer.from(Int16Array.from([1, 2, 3, 4, 5, 6]).buffer));
    expect(accumulator.finish(3)).toEqual([0.333, 0.667, 1]);
  });

  it('silence : pics nuls', () => {
    const accumulator = new PeakAccumulator(2);
    accumulator.push(Buffer.alloc(8));
    expect(accumulator.finish(10)).toEqual([0, 0]);
  });
});

const probe = (video: boolean): MediaProbe => ({
  path: '/v/a',
  name: 'a',
  size: 1,
  duration: 60,
  video: video ? { codec: 'h264', width: 640, height: 360 } : null,
  audio: { codec: 'aac', channels: 2, sampleRate: 44100 },
});

describe('export', () => {
  it('rapide : conteneur d’origine ; précis : MP4 ou format audio d’origine', () => {
    expect(trimOutput('/v/a.mkv', probe(true), 'fast')).toEqual({ ext: 'mkv', muxer: 'matroska' });
    expect(trimOutput('/v/a.xyz', probe(true), 'fast')).toEqual({ ext: 'mkv', muxer: 'matroska' });
    expect(trimOutput('/v/a.mov', probe(true), 'precise')).toEqual({ ext: 'mp4', format: 'mp4' });
    expect(trimOutput('/v/a.flac', probe(false), 'precise')).toEqual({
      ext: 'flac',
      format: 'flac',
    });
    expect(trimOutput('/v/a.wma', probe(false), 'precise')).toEqual({ ext: 'mp3', format: 'mp3' });
  });

  it('copie sans réencodage, début et fin avant le fichier d’entrée', () => {
    const args = fastTrimArgs({
      source: '/v/a.mp4',
      output: '/v/o.part',
      start: 1800,
      end: 1830,
      muxer: 'mp4',
    });
    expect(args.slice(args.indexOf('-ss'), args.indexOf('-i') + 2)).toEqual([
      '-ss',
      '1800.000',
      '-to',
      '1830.000',
      '-i',
      '/v/a.mp4',
    ]);
    expect(args).toEqual(expect.arrayContaining(['-c', 'copy', '-avoid_negative_ts', 'make_zero']));
    expect(args.slice(-3)).toEqual(['-f', 'mp4', '/v/o.part']);
  });

  it('nom du fichier produit', () => {
    expect(trimBaseName('/v/Cours.mp4', 3723.4)).toBe('Cours (extrait 1h02m03s)');
    expect(trimBaseName('/v/Cours.mp4', 65)).toBe('Cours (extrait 01m05s)');
  });

  it('miniatures : positions régulières, recherche sur l’image clé', () => {
    expect(thumbnailTimes(3600, 40)).toHaveLength(40);
    expect(thumbnailTimes(3600, 40)[0]).toBe(45);
    expect(thumbnailTimes(6, 40)).toEqual([0.5, 1.5, 2.5, 3.5, 4.5, 5.5]);
    expect(thumbnailArgs('/v/a.mp4', 45, 54, '/c/t.jpg')).toEqual(
      expect.arrayContaining([
        '-skip_frame',
        'nokey',
        '-ss',
        '45.00',
        '-frames:v',
        '1',
        'scale=-2:54',
      ]),
    );
  });
});
