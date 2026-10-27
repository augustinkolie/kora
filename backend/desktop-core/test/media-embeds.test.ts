import { describe, expect, it } from 'vitest';
import { analyzeArgs, downloadArgs } from '../src/core/media/args';
import {
  EMBED_MAX_CANDIDATES,
  embedCandidates,
  isPrivateHost,
  needsEmbedLookup,
  pageReferer,
} from '../src/core/media/embeds';
import { mediaFailure } from '../src/core/media/errors';

const PAGE = 'https://actu.exemple.org/videos/match-du-jour.html';

const page = (body: string) =>
  `<!doctype html><html><head><title>Match du jour</title></head><body>${body}</body></html>`;

describe('embedCandidates', () => {
  it('iframe simple, guillemets doubles, entités décodées', () => {
    const html = page(
      '<div class="video"><iframe width="640" height="360" src="https://lecteur.exemple.net/embed/abc123?autoplay=0&amp;t=12" allowfullscreen></iframe></div>',
    );
    expect(embedCandidates(html, PAGE)).toEqual([
      'https://lecteur.exemple.net/embed/abc123?autoplay=0&t=12',
    ]);
  });

  it('guillemets simples, attribut sans guillemets, majuscules', () => {
    const html = page(
      "<IFRAME SRC='https://a.exemple.net/player/1'></IFRAME><iframe src=https://b.exemple.net/embed/2 frameborder=0></iframe>",
    );
    expect(embedCandidates(html, PAGE)).toEqual([
      'https://a.exemple.net/player/1',
      'https://b.exemple.net/embed/2',
    ]);
  });

  it('adresses relatives et sans protocole résolues depuis la page', () => {
    const html = page(
      '<iframe src="/lecteur/embed/9"></iframe><iframe src="//cdn.exemple.net/player.html?id=4"></iframe>',
    );
    expect(embedCandidates(html, PAGE)).toEqual([
      'https://actu.exemple.org/lecteur/embed/9',
      'https://cdn.exemple.net/player.html?id=4',
    ]);
  });

  it('chargement différé : data-src quand src est vide ou about:blank', () => {
    const html = page(
      '<iframe src="about:blank" data-src="https://lecteur.exemple.net/embed/lazy"></iframe><iframe data-src="https://lecteur.exemple.net/embed/lazy2"></iframe>',
    );
    expect(embedCandidates(html, PAGE)).toEqual([
      'https://lecteur.exemple.net/embed/lazy',
      'https://lecteur.exemple.net/embed/lazy2',
    ]);
  });

  it('page sans iframe : aucun lecteur', () => {
    expect(
      embedCandidates(page('<p>Aucune vidéo ici.</p><video src="/v.mp4"></video>'), PAGE),
    ).toEqual([]);
  });

  it('publicités, widgets et schémas non web écartés', () => {
    const html = page(
      [
        '<iframe src="https://googleads.g.doubleclick.net/pagead/ads?x=1"></iframe>',
        '<iframe src="https://tpc.googlesyndication.com/safeframe/1-0-40/html/container.html"></iframe>',
        '<iframe src="https://www.google.com/recaptcha/api2/anchor?k=1"></iframe>',
        '<iframe src="https://www.facebook.com/plugins/like.php?href=x"></iframe>',
        '<iframe src="javascript:void(0)"></iframe>',
        '<iframe src="data:text/html,bonjour"></iframe>',
        '<iframe src="https://lecteur.exemple.net/embed/ok"></iframe>',
      ].join(''),
    );
    expect(embedCandidates(html, PAGE)).toEqual(['https://lecteur.exemple.net/embed/ok']);
  });

  it('lecteurs probables d’abord, doublons et ancres retirés, 3 au plus', () => {
    const html = page(
      [
        '<iframe src="https://meteo.exemple.com/widget"></iframe>',
        '<iframe src="https://lecteur.exemple.net/embed/1#debut"></iframe>',
        '<iframe src="https://lecteur.exemple.net/embed/1"></iframe>',
        '<iframe src="https://stream.exemple.tv/v/2"></iframe>',
        '<iframe src="https://video.exemple.io/3"></iframe>',
        '<iframe src="https://lecteur.exemple.net/player/4"></iframe>',
      ].join(''),
    );
    const candidates = embedCandidates(html, PAGE);
    expect(candidates).toHaveLength(EMBED_MAX_CANDIDATES);
    expect(candidates).toEqual([
      'https://lecteur.exemple.net/embed/1',
      'https://stream.exemple.tv/v/2',
      'https://video.exemple.io/3',
    ]);
  });

  it('une page publique ne peut pas viser une adresse locale ou privée', () => {
    const html = page(
      [
        '<iframe src="http://127.0.0.1:8080/embed/1"></iframe>',
        '<iframe src="http://192.168.1.1/player"></iframe>',
        '<iframe src="http://localhost/embed"></iframe>',
        '<iframe src="http://[::1]/embed"></iframe>',
      ].join(''),
    );
    expect(embedCandidates(html, PAGE)).toEqual([]);
    // Page elle-même locale (serveur de développement, réseau de l'entreprise) : admis.
    expect(embedCandidates(html, 'http://127.0.0.1:3000/page')).toHaveLength(3);
  });
});

describe('isPrivateHost', () => {
  it.each([
    ['localhost', true],
    ['intranet.local', true],
    ['127.0.0.1', true],
    ['10.2.3.4', true],
    ['172.16.0.1', true],
    ['172.32.0.1', false],
    ['192.168.0.10', true],
    ['169.254.1.1', true],
    ['[::1]', true],
    ['[fd00::1]', true],
    ['8.8.8.8', false],
    ['lecteur.exemple.net', false],
  ])('%s → %s', (host, expected) => {
    expect(isPrivateHost(host)).toBe(expected);
  });
});

describe('needsEmbedLookup', () => {
  it('erreurs réelles de yt-dlp 2026.10.21', () => {
    expect(
      needsEmbedLookup([
        'WARNING: [generic] Falling back on generic information extractor',
        'ERROR: Unsupported URL: http://127.0.0.1:8601/article',
      ]),
    ).toBe(true);
    expect(needsEmbedLookup(['ERROR: [generic] abc: No video formats found!'])).toBe(true);
    expect(
      needsEmbedLookup([
        'ERROR: [generic] 1?a=1&b=2: Unable to download webpage: HTTP Error 403: Forbidden (caused by <HTTPError 403: Forbidden>)',
      ]),
    ).toBe(false);
    expect(needsEmbedLookup(['ERROR: [youtube] abc: Private video'])).toBe(false);
  });
});

describe('refus du lecteur', () => {
  it('403 de yt-dlp 2026.10.21 : accès refusé, et non « le site ne répond pas »', () => {
    expect(
      mediaFailure([
        'ERROR: [generic] 1?a=1&b=2: Unable to download webpage: HTTP Error 403: Forbidden (caused by <HTTPError 403: Forbidden>)',
      ]),
    ).toMatchObject({ code: 'FORBIDDEN', ipcCode: 'AUTH_REQUIRED' });
    expect(
      mediaFailure(['ERROR: [generic] x: Unable to download webpage: HTTP Error 503']).code,
    ).toBe('NETWORK');
  });
});

describe('Referer', () => {
  it('origine de la page, comme un navigateur qui charge l’iframe', () => {
    expect(pageReferer(PAGE)).toBe('https://actu.exemple.org/');
  });

  it('passé en arguments séparés à l’analyse et au téléchargement, absent sinon', () => {
    const analyze = analyzeArgs(
      'https://lecteur.exemple.net/embed/1',
      'cache',
      null,
      pageReferer(PAGE),
    );
    const index = analyze.indexOf('--add-header');
    expect(analyze.slice(index, index + 2)).toEqual([
      '--add-header',
      'Referer:https://actu.exemple.org/',
    ]);
    expect(analyze.at(-1)).toBe('https://lecteur.exemple.net/embed/1');
    expect(analyzeArgs('https://exemple.org/v', 'cache')).not.toContain('--add-header');

    const options = {
      url: PAGE,
      choice: { kind: 'video', height: 720 } as const,
      dir: 'videos',
      cacheDir: 'cache',
      aria2Path: 'aria2c',
      ffmpegDir: 'ffmpeg',
      pathFile: 'chemin.txt',
      speedLimit: 0,
    };
    const download = downloadArgs({
      ...options,
      infoJson: 'info.json',
      referer: 'https://actu.exemple.org/',
    });
    expect(download).toContain('Referer:https://actu.exemple.org/');
    expect(download.slice(-2)).toEqual(['--load-info-json', 'info.json']);
    expect(downloadArgs(options)).not.toContain('--add-header');
  });
});
