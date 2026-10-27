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
    });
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
