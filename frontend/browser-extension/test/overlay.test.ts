// Bouton sur les vidéos : adresse envoyée, styles isolés dans le Shadow DOM.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tokensForShadow } from '../src/shadow-tokens';
import { videoTarget } from '../src/video-target';

describe('videoTarget', () => {
  it('fichier vidéo http(s) d’un site quelconque : la source elle-même', () => {
    expect(
      videoTarget('https://cours.exemple.org/lecon-3', 'https://cdn.exemple.org/lecon-3.mp4'),
    ).toEqual({
      url: 'https://cdn.exemple.org/lecon-3.mp4',
      kind: 'media',
      // Autre origine : le navigateur n'envoie que l'origine de la page.
      referer: 'https://cours.exemple.org/',
    });
    // Même origine : l'adresse complète de la page, sans l'ancre.
    expect(
      videoTarget('https://cours.exemple.org/lecon-3#video', 'https://cours.exemple.org/v.mp4')
        .referer,
    ).toBe('https://cours.exemple.org/lecon-3');
  });

  it('fichier lu dans un lecteur intégré : le cadre du lecteur en Referer', () => {
    expect(
      videoTarget(
        'https://lecteur.exemple.net/embed/42',
        'https://cdn.lecteur.exemple.net/42.mp4',
        { inFrame: true, referrer: 'https://actu.exemple.org/' },
      ),
    ).toEqual({
      url: 'https://cdn.lecteur.exemple.net/42.mp4',
      kind: 'media',
      referer: 'https://lecteur.exemple.net/',
    });
  });

  it('flux d’un lecteur intégré : le cadre, avec la page qui l’intègre en Referer', () => {
    expect(
      videoTarget(
        'https://lecteur.exemple.net/embed/42?a=1',
        'blob:https://lecteur.exemple.net/9',
        {
          inFrame: true,
          referrer: 'https://actu.exemple.org/',
        },
      ),
    ).toEqual({
      url: 'https://lecteur.exemple.net/embed/42?a=1',
      kind: 'page',
      referer: 'https://actu.exemple.org/',
    });
    // YouTube intégré dans un article.
    expect(
      videoTarget('https://www.youtube.com/embed/QzZflH4liuU', 'blob:https://www.youtube.com/1', {
        inFrame: true,
        referrer: 'https://actu.exemple.org/article',
      }),
    ).toEqual({
      url: 'https://www.youtube.com/embed/QzZflH4liuU',
      kind: 'page',
      referer: 'https://actu.exemple.org/article',
    });
  });

  it('page principale, cadre sans referrer ou referrer non web : aucun Referer', () => {
    const blob = 'blob:https://lecteur.exemple.net/9';
    expect(videoTarget('https://lecteur.exemple.net/v/1', blob).referer).toBeUndefined();
    for (const referrer of ['', 'about:blank', 'chrome://newtab/']) {
      expect(
        videoTarget('https://lecteur.exemple.net/v/1', blob, { inFrame: true, referrer }).referer,
      ).toBeUndefined();
    }
    expect(videoTarget('file:///C:/page.html', 'https://cdn.exemple.org/v.mp4').referer).toBe(
      undefined,
    );
  });

  it('flux blob: ou plateforme connue : la page ; YouTube sans la playlist ni le Mix', () => {
    expect(
      videoTarget(
        'https://www.youtube.com/watch?v=QzZflH4liuU&list=RDQzZflH4liuU&start_radio=1',
        'blob:https://www.youtube.com/0b1c',
      ),
    ).toEqual({ url: 'https://www.youtube.com/watch?v=QzZflH4liuU', kind: 'page' });
    expect(
      videoTarget('https://www.facebook.com/watch/?v=123', 'https://video.xx.fbcdn.net/v.mp4'),
    ).toEqual({ url: 'https://www.facebook.com/watch/?v=123', kind: 'page' });
    expect(videoTarget('https://exemple.org/direct', '')).toEqual({
      url: 'https://exemple.org/direct',
      kind: 'page',
    });
  });
});

describe('tokensForShadow', () => {
  it('toutes les variables du thème passent de :root à :host, couleurs comprises', () => {
    const tokens = readFileSync(join(__dirname, '..', '..', 'design-system', 'tokens.css'), 'utf8');
    const shadow = tokensForShadow(tokens);
    expect(shadow).not.toContain(':root');
    expect(shadow).toContain(":host([data-theme='light'])");
    expect(shadow).toContain(":host([data-theme='dark'])");
    expect(shadow.match(/--accent:/g)).toHaveLength(tokens.match(/--accent:/g)?.length ?? 0);
  });
});
