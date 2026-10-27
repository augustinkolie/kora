// Normalisation des formats sur de vraies sorties de `yt-dlp -J` (yt-dlp 2026.10.21).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeArgs, downloadArgs } from '../src/core/media/args';
import {
  FORMAT_SORT,
  formatsWithoutSize,
  normalizeInfo,
  type YtFormat,
  type YtInfo,
} from '../src/core/media/formats';

const fixture = (name: string) =>
  JSON.parse(readFileSync(join(__dirname, 'fixtures', 'yt-dlp', name), 'utf8')) as YtInfo;

describe('normalizeInfo', () => {
  it('archive.org (réel) : formats complets avec taille exacte, audio extrait du meilleur fichier', () => {
    const analysis = normalizeInfo(
      fixture('archive-org.json'),
      'https://archive.org/details/BigBuckBunny_124',
    );
    expect(analysis).toMatchObject({
      kind: 'video',
      title: 'Big Buck Bunny',
      site: 'ArchiveOrg',
      duration: 596.46,
    });
    if (analysis.kind !== 'video') throw new Error('vidéo attendue');
    expect(analysis.video).toEqual([
      { height: 720, ext: 'avi', size: 332_243_668 },
      { height: 360, ext: 'mp4', size: 61_878_609 },
      { height: 300, ext: 'ogv', size: 46_935_223 },
    ]);
    // MP3 192 kbit/s × 596,46 s ; M4A : aucun débit audio connu.
    expect(analysis.audio).toEqual([
      { format: 'mp3', size: 14_315_040 },
      { format: 'm4a', size: null },
    ]);
  });

  it('DASH (réel) : vidéo sans son + audio séparé, fusionnés en MP4', () => {
    const info = fixture('dash.json');
    const url = info.webpage_url ?? '';
    const sizes = new Map([
      ['v720', 347_244],
      ['v360', 147_263],
      ['a', 49_992],
    ]);
    const analysis = normalizeInfo(info, url, sizes);
    if (analysis.kind !== 'video') throw new Error('vidéo attendue');
    expect(analysis.video).toEqual([
      { height: 720, ext: 'mp4', fps: 25, size: 347_244 + 49_992 },
      { height: 360, ext: 'mp4', fps: 25, size: 147_263 + 49_992 },
    ]);
    expect(analysis.audio).toEqual([
      // Durée inconnue : la taille du MP3 ne peut pas être estimée.
      { format: 'mp3', size: null },
      { format: 'm4a', size: 49_992 },
    ]);
  });

  it('DASH sans taille : les formats retenus sont demandés au serveur', () => {
    const info = fixture('dash.json');
    expect(
      formatsWithoutSize(info)
        .map((format) => format.format_id)
        .sort(),
    ).toEqual(['a', 'v360', 'v720']);
    const analysis = normalizeInfo(info, info.webpage_url ?? '');
    if (analysis.kind !== 'video') throw new Error('vidéo attendue');
    expect(analysis.video.map((option) => option.size)).toEqual([null, null]);
  });

  it('Wikimedia (réel) : vidéo muette sans audio séparé écartée, tailles par débit × durée', () => {
    const analysis = normalizeInfo(
      fixture('wikimedia.json'),
      'https://commons.wikimedia.org/wiki/File:Elephants_Dream_(2006).webm',
    );
    if (analysis.kind !== 'video') throw new Error('vidéo attendue');
    expect(analysis.site).toBe('Wikimedia');
    // Le 360p (MOV sans son) n'est pas proposé : yt-dlp prendrait le 240p avec son.
    expect(analysis.video.map(({ height, ext }) => ({ height, ext }))).toEqual([
      { height: 1080, ext: 'webm' },
      { height: 480, ext: 'webm' },
      { height: 240, ext: 'webm' },
    ]);
    expect(analysis.video[0]?.size).toBe(840_078_359);
    // ~275 kbit/s × 658 s ≈ 22,6 Mo.
    expect(analysis.video[2]?.size).toBeGreaterThan(22_500_000);
    expect(analysis.video[2]?.size).toBeLessThan(22_700_000);
  });

  it('playlist (flux RSS réel, à plat) : 10 éléments avec titre et lien', () => {
    const info = fixture('playlist-rss.json');
    const analysis = normalizeInfo(info, info.webpage_url ?? '');
    if (analysis.kind !== 'playlist') throw new Error('playlist attendue');
    expect(analysis.title).toBe('Podcast de test');
    expect(analysis.truncated).toBe(false);
    expect(analysis.entries).toHaveLength(10);
    expect(analysis.entries[0]).toMatchObject({ title: 'Épisode 1', duration: null });
    expect(analysis.entries[0]?.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/ep-1\.m4a/);
    expect(formatsWithoutSize(info)).toEqual([]);
  });

  it('taille approchée, puis débit × durée ; storyboards ignorés', () => {
    const formats: YtFormat[] = [
      { format_id: 'sb0', ext: 'mhtml', protocol: 'mhtml', vcodec: 'none', acodec: 'none' },
      { format_id: '140', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', tbr: 129.5 },
      { format_id: '251', ext: 'webm', vcodec: 'none', acodec: 'opus', filesize: 3_000_000 },
      { format_id: '18', ext: 'mp4', vcodec: 'avc1', acodec: 'mp4a', height: 360, filesize: 9e6 },
      { format_id: '136', ext: 'mp4', vcodec: 'avc1', acodec: 'none', height: 720, tbr: 1000 },
      {
        format_id: '137',
        ext: 'mp4',
        vcodec: 'avc1',
        acodec: 'none',
        height: 1080,
        filesize_approx: 40_000_000,
      },
    ];
    const analysis = normalizeInfo(
      { _type: 'video', id: 'x', title: '  Titre  ', duration: 200, formats },
      'https://exemple.invalid/v',
    );
    if (analysis.kind !== 'video') throw new Error('vidéo attendue');
    expect(analysis.title).toBe('Titre');
    expect(analysis.site).toBe('exemple.invalid');
    // Meilleur audio selon l'ordre de yt-dlp : le dernier (251).
    expect(analysis.video).toEqual([
      { height: 1080, ext: 'mp4', size: 40_000_000 + 3_000_000 },
      { height: 720, ext: 'mp4', size: 25_000_000 + 3_000_000 },
      { height: 360, ext: 'mp4', size: 9_000_000 },
    ]);
    expect(analysis.audio).toEqual([
      { format: 'mp3', size: 4_800_000 },
      { format: 'm4a', size: Math.round(((129.5 * 1000) / 8) * 200) },
    ]);
  });

  it('lien direct sans définition : une seule qualité, « la meilleure »', () => {
    const analysis = normalizeInfo(
      {
        _type: 'video',
        id: 'clip',
        title: 'clip',
        formats: [
          { format_id: '0', ext: 'mp4', url: 'http://x.invalid/clip.mp4', protocol: 'http' },
        ],
      },
      'http://x.invalid/clip.mp4',
    );
    if (analysis.kind !== 'video') throw new Error('vidéo attendue');
    expect(analysis.video).toEqual([{ height: null, ext: 'mp4', size: null }]);
  });

  it('playlist tronquée au-delà de 1 000 éléments, entrées sans lien ignorées', () => {
    const entries: YtInfo[] = Array.from({ length: 1001 }, (_, index) => ({
      url: `https://exemple.invalid/v/${index}`,
      title: `Vidéo ${index}`,
      duration: 60,
    }));
    entries.push({ id: 'sans-lien', url: 'abc' });
    const analysis = normalizeInfo(
      { _type: 'playlist', title: 'Liste', entries },
      'https://exemple.invalid/p',
    );
    if (analysis.kind !== 'playlist') throw new Error('playlist attendue');
    expect(analysis.entries).toHaveLength(1000);
    expect(analysis.truncated).toBe(true);
  });
});

describe('FORMAT_SORT', () => {
  it('H.264 et AAC préférés à définition égale, à l’analyse comme au téléchargement', () => {
    // Vérifié avec yt-dlp 2026.10.21 sur une vidéo YouTube : sans ce tri, 720p en AV1 et 1080p
    // en VP9 (illisibles par le Lecteur multimédia de Windows) ; avec, H.264 + AAC.
    expect(FORMAT_SORT).toBe('res,vcodec:h264,acodec:aac,ext:mp4:m4a');
    const sortOf = (args: string[]) => args[args.indexOf('-S') + 1];
    expect(sortOf(analyzeArgs('https://exemple.org/v', 'cache'))).toBe(FORMAT_SORT);
    const download = downloadArgs({
      url: 'https://exemple.org/v',
      choice: { kind: 'video', height: 720 },
      dir: 'videos',
      cacheDir: 'cache',
      aria2Path: 'aria2c',
      ffmpegDir: 'ffmpeg',
      pathFile: 'chemin.txt',
      speedLimit: 0,
    });
    expect(sortOf(download)).toBe(FORMAT_SORT);
  });
});
