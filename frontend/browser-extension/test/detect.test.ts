// Repérage des médias et fichiers d'une page (fonction injectée par le popup).
import { brand } from '@app/shared/brand';
import { beforeEach, describe, expect, it } from 'vitest';
import { collectPage } from '../src/detect';
import { en, fr } from '../src/messages';

beforeEach(() => {
  window.history.replaceState(null, '', '/videos/clip-du-jour');
  document.title = 'Clip du jour';
});

describe('collectPage', () => {
  it('vidéos et sons lus par la page, liens vers des fichiers et magnets, adresses absolues', () => {
    document.body.innerHTML = `
      <video src="/media/clip.mp4" title="Clip"></video>
      <video><source src="https://cdn.exemple.org/flux/720.webm"></video>
      <audio src="podcast.mp3"></audio>
      <a href="/logiciels/setup.exe">Installateur</a>
      <a href="magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567">Torrent</a>
      <a href="/autre-page">Une page</a>
      <a href="https://exemple.org/doc.PDF?version=2"> Notice   PDF </a>`;
    const page = collectPage();
    expect(page.title).toBe('Clip du jour');
    expect(page.url).toBe(`${location.origin}/videos/clip-du-jour`);
    expect(page.items).toEqual([
      { url: `${location.origin}/media/clip.mp4`, kind: 'video', label: 'Clip' },
      { url: 'https://cdn.exemple.org/flux/720.webm', kind: 'video', label: '720.webm' },
      { url: `${location.origin}/videos/podcast.mp3`, kind: 'audio', label: 'podcast.mp3' },
      { url: `${location.origin}/logiciels/setup.exe`, kind: 'file', label: 'Installateur' },
      {
        url: 'magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567',
        kind: 'magnet',
        label: 'Torrent',
      },
      { url: 'https://exemple.org/doc.PDF?version=2', kind: 'file', label: 'Notice PDF' },
    ]);
  });

  it('flux internes (blob:, data:), doublons et page elle-même ignorés ; 50 éléments au plus', () => {
    document.body.innerHTML = `
      <video src="blob:https://exemple.org/1234"></video>
      <a href="data:text/plain,abc">Données</a>
      <a href="/a.zip">A</a><a href="/a.zip">A encore</a>
      <a href="/videos/clip-du-jour">Cette page</a>
      ${Array.from({ length: 60 }, (_, i) => `<a href="/f${i}.zip">f${i}</a>`).join('')}`;
    const { items } = collectPage();
    expect(items[0]).toMatchObject({ label: 'A' });
    expect(items.some((item) => item.url.startsWith('blob:') || item.url.startsWith('data:'))).toBe(
      false,
    );
    expect(new Set(items.map((item) => item.url)).size).toBe(items.length);
    expect(items).toHaveLength(50);
  });
});

describe('textes', () => {
  it('français et anglais : mêmes clés, nom du produit jamais écrit en dur', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
    for (const text of [...Object.values(fr), ...Object.values(en)]) {
      expect(text.toLowerCase()).not.toContain(brand.productName.toLowerCase());
    }
  });
});
