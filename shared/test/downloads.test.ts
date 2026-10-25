import { describe, expect, it } from 'vitest';
import {
  addDownloadsInputSchema,
  categoryOf,
  downloadInputSchema,
  fileNameFromUrl,
  isAbsolutePath,
  isValidFileName,
} from '../src/downloads';
import { settingsPatchSchema } from '../src/settings';

describe('catégories (§7.1)', () => {
  it('par extension, insensible à la casse', () => {
    expect(categoryOf('film.MKV')).toBe('video');
    expect(categoryOf('chanson.mp3')).toBe('audio');
    expect(categoryOf('cours.pdf')).toBe('document');
    expect(categoryOf('photos.zip')).toBe('archive');
    expect(categoryOf('setup.exe')).toBe('program');
    expect(categoryOf('sans-extension')).toBe('other');
    expect(categoryOf('image.xyz')).toBe('other');
  });
});

describe('noms de fichiers', () => {
  it('nom tiré de l’URL, décodé, sans la requête', () => {
    expect(fileNameFromUrl('https://a.b/c/mon%20fichier.zip?x=1')).toBe('mon fichier.zip');
    expect(fileNameFromUrl('https://a.b/')).toBeUndefined();
    expect(fileNameFromUrl('https://a.b/dossier/..%2F..%2Fsecret')).toBeUndefined();
    expect(fileNameFromUrl('pas une url')).toBeUndefined();
  });

  it('refuse les noms invalides sous Windows ou dangereux', () => {
    for (const name of ['', '.', '..', 'a/b', 'a\\b', 'a:b', 'con.txt', 'NUL', 'fin.', 'x?.zip']) {
      expect(isValidFileName(name), name).toBe(false);
    }
    expect(isValidFileName('Vidéo de famille (2026).mp4')).toBe(true);
  });

  it('chemins absolus Windows et Linux', () => {
    expect(isAbsolutePath('C:\\Users\\x')).toBe(true);
    expect(isAbsolutePath('D:/Téléchargements')).toBe(true);
    expect(isAbsolutePath('/home/x')).toBe(true);
    expect(isAbsolutePath('relatif/x')).toBe(false);
    expect(isAbsolutePath('\\\\serveur\\partage')).toBe(false);
  });
});

describe('schémas', () => {
  it('ajout de liens : HTTP(S) ou FTP, 500 au plus, renommage pour un seul lien', () => {
    const base = { dir: 'C:\\Téléchargements', urls: ['https://a.b/f.zip'] };
    expect(addDownloadsInputSchema.parse(base).segments).toBe(16);
    expect(addDownloadsInputSchema.safeParse({ ...base, urls: ['file:///C:/x'] }).success).toBe(
      false,
    );
    expect(
      addDownloadsInputSchema.safeParse({ ...base, urls: ['javascript:alert(1)'] }).success,
    ).toBe(false);
    expect(
      addDownloadsInputSchema.safeParse({
        ...base,
        urls: ['https://a/1', 'https://a/2'],
        fileName: 'x.zip',
      }).success,
    ).toBe(false);
    expect(addDownloadsInputSchema.safeParse({ ...base, fileName: '../x.zip' }).success).toBe(
      false,
    );
    expect(addDownloadsInputSchema.safeParse({ ...base, dir: 'relatif' }).success).toBe(false);
  });

  it('entrée d’une tâche : lien ou torrent', () => {
    expect(
      downloadInputSchema.safeParse({
        kind: 'uri',
        url: 'https://a.b/f',
        dir: '/home/x',
        segments: 4,
      }).success,
    ).toBe(true);
    expect(
      downloadInputSchema.safeParse({
        kind: 'torrent',
        torrentFile: '/home/x/t.torrent',
        source: 'magnet:?xt=urn:btih:abc',
        dir: '/home/x',
        selectFiles: [1, 3],
      }).success,
    ).toBe(true);
  });

  it('réglages de téléchargement validés', () => {
    expect(settingsPatchSchema.safeParse({ downloadDir: 'C:\\D' }).success).toBe(true);
    expect(settingsPatchSchema.safeParse({ downloadDir: 'relatif' }).success).toBe(false);
    expect(settingsPatchSchema.safeParse({ recentDirs: Array(6).fill('/x') }).success).toBe(false);
    expect(
      settingsPatchSchema.safeParse({ categoryDirs: { video: '/v', inconnu: '/x' } }).success,
    ).toBe(false);
    expect(settingsPatchSchema.safeParse({ speedLimit: -1 }).success).toBe(false);
  });
});
