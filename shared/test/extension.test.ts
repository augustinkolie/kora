import { describe, expect, it } from 'vitest';
import {
  formatPairingCode,
  incomingTarget,
  isSendableUrl,
  normalizePairingCode,
  sendRequestSchema,
} from '../src/extension.ts';

describe('code d’association', () => {
  it('20 caractères base32 Crockford en 5 groupes, différents d’un tirage à l’autre', () => {
    const code = formatPairingCode(crypto.getRandomValues(new Uint8Array(13)));
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){4}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(formatPairingCode(new Uint8Array(13))).toBe('0000-0000-0000-0000-0000');
    expect(formatPairingCode(new Uint8Array(13).fill(255))).toBe('ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ');
    expect(code).not.toBe(formatPairingCode(crypto.getRandomValues(new Uint8Array(13))));
  });

  it('saisie tolérante : minuscules, espaces, O/0 et I/L/1 ; mauvais format refusé', () => {
    expect(normalizePairingCode(' abcd efgh jkmn pqrs tvwx ')).toBe('ABCD-EFGH-JKMN-PQRS-TVWX');
    expect(normalizePairingCode('O1lI-0000-0000-0000-0000')).toBe('0111-0000-0000-0000-0000');
    expect(normalizePairingCode('ABCD-EFGH')).toBeNull();
    expect(normalizePairingCode('ABCD-EFGH-JKMN-PQRS-TVWU')).toBeNull();
  });
});

describe('liens reçus', () => {
  it('fichiers et magnets → Téléchargements ; pages → Médias', () => {
    expect(incomingTarget('https://exemple.org/setup.EXE?x=1')).toBe('downloads');
    expect(incomingTarget('https://cdn.exemple.org/films/clip.mp4')).toBe('downloads');
    expect(incomingTarget('magnet:?xt=urn:btih:abc')).toBe('downloads');
    expect(incomingTarget('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('media');
    expect(incomingTarget('https://exemple.org/article.html')).toBe('media');
    expect(incomingTarget('https://exemple.org/')).toBe('media');
  });

  it('seules les adresses web, FTP et magnet sont acceptées', () => {
    expect(isSendableUrl('https://exemple.org/a')).toBe(true);
    expect(isSendableUrl('ftp://exemple.org/a.zip')).toBe(true);
    expect(isSendableUrl('magnet:?xt=urn:btih:abc')).toBe(true);
    for (const url of [
      'file:///C:/Windows/win.ini',
      'javascript:alert(1)',
      'chrome://settings',
      'pas une adresse',
    ]) {
      expect(isSendableUrl(url)).toBe(false);
    }
    expect(isSendableUrl(`https://exemple.org/${'a'.repeat(5000)}`)).toBe(false);
    expect(
      sendRequestSchema.safeParse({ url: 'https://exemple.org', kind: 'page', extra: 1 }).success,
    ).toBe(false);
  });
});
