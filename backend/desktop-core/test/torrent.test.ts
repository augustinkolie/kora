import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  bdecode,
  bencode,
  magnetInfoHash,
  parseTorrent,
  TorrentError,
} from '../src/core/downloads/torrent';

const b = (text: string) => Buffer.from(text);

function multiFileTorrent() {
  const info = {
    name: b('Cours de français'),
    'piece length': 16384,
    pieces: Buffer.alloc(20),
    files: [
      { length: 1000, path: [b('vidéos'), b('leçon 1.mp4')] },
      { length: 250, path: [b('notes.pdf')] },
    ],
  };
  return { info, data: bencode({ announce: b('http://tracker.invalid/announce'), info }) };
}

describe('bencode', () => {
  it('décode entiers, chaînes, listes et dictionnaires', () => {
    const value = bdecode(b('d3:agei42e4:listli1ei-2ee4:name4:Korae'));
    expect(value).toEqual({ age: 42, list: [1, -2], name: b('Kora') });
  });

  it('aller-retour encodage / décodage', () => {
    const value = { a: [1, b('x'), { c: 3 }], z: b('fin') };
    expect(bdecode(bencode(value))).toEqual(value);
  });

  it('refuse les contenus malformés, tronqués ou suivis de données', () => {
    for (const bad of ['', 'i12', '5:abc', 'l1:a', 'd1:ai1e', 'x', 'i1ei2e', 'iabce']) {
      expect(() => bdecode(b(bad)), bad).toThrow(TorrentError);
    }
  });

  it('refuse une imbrication excessive (protection de la pile)', () => {
    expect(() => bdecode(b('l'.repeat(1000) + 'e'.repeat(1000)))).toThrow(TorrentError);
  });
});

describe('parseTorrent', () => {
  it('multi-fichiers : chemins UTF-8, tailles, indices aria2, empreinte', () => {
    const { info, data } = multiFileTorrent();
    expect(parseTorrent(data)).toEqual({
      name: 'Cours de français',
      infoHash: createHash('sha1').update(bencode(info)).digest('hex'),
      totalSize: 1250,
      files: [
        { index: 1, path: 'Cours de français/vidéos/leçon 1.mp4', size: 1000 },
        { index: 2, path: 'Cours de français/notes.pdf', size: 250 },
      ],
    });
  });

  it('mono-fichier', () => {
    const data = bencode({
      info: { name: b('film.mkv'), length: 5000, 'piece length': 1, pieces: Buffer.alloc(20) },
    });
    expect(parseTorrent(data).files).toEqual([{ index: 1, path: 'film.mkv', size: 5000 }]);
  });

  it('refuse un torrent sans dictionnaire info ou sans nom', () => {
    expect(() => parseTorrent(bencode({ announce: b('x') }))).toThrow(TorrentError);
    expect(() => parseTorrent(bencode({ info: { length: 1 } }))).toThrow(TorrentError);
  });
});

describe('magnetInfoHash', () => {
  it('hexadécimal et base32', () => {
    const hex = 'c12fe1c06bba254a9dc9f519b335aa7c1367a88a';
    expect(magnetInfoHash(`magnet:?xt=urn:btih:${hex.toUpperCase()}&dn=x`)).toBe(hex);
    // Même empreinte en base32 (RFC 4648).
    expect(magnetInfoHash('magnet:?xt=urn:btih:YEX6DQDLXISUVHOJ6UM3GNNKPQJWPKEK')).toBe(hex);
    expect(magnetInfoHash('magnet:?dn=sans-empreinte')).toBeUndefined();
  });
});
