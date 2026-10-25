import { createHash } from 'node:crypto';

/** Valeur bencode : les chaînes restent des octets (noms de fichiers en UTF-8, empreintes binaires). */
export type BValue = number | Buffer | BValue[] | { [key: string]: BValue };

export class TorrentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TorrentError';
  }
}

const MAX_DEPTH = 64;

/** Décode un document bencode complet ; rejette tout contenu malformé ou tronqué. */
export function bdecode(data: Buffer): BValue {
  let position = 0;

  const fail = (): never => {
    throw new TorrentError('Fichier torrent illisible.');
  };

  const readUntil = (char: number): string => {
    const end = data.indexOf(char, position);
    if (end === -1) fail();
    const text = data.toString('latin1', position, end);
    position = end + 1;
    return text;
  };

  const parse = (depth: number): BValue => {
    if (depth > MAX_DEPTH || position >= data.length) fail();
    const byte = data[position] ?? -1;
    if (byte === 0x69 /* i */) {
      position += 1;
      const text = readUntil(0x65 /* e */);
      if (!/^-?\d+$/.test(text)) fail();
      return Number(text);
    }
    if (byte === 0x6c /* l */) {
      position += 1;
      const list: BValue[] = [];
      while (data[position] !== 0x65) list.push(parse(depth + 1));
      position += 1;
      return list;
    }
    if (byte === 0x64 /* d */) {
      position += 1;
      const dict: { [key: string]: BValue } = Object.create(null) as { [key: string]: BValue };
      while (data[position] !== 0x65) {
        const key = parse(depth + 1);
        if (!Buffer.isBuffer(key)) fail();
        dict[(key as Buffer).toString('utf8')] = parse(depth + 1);
      }
      position += 1;
      return dict;
    }
    if (byte >= 0x30 && byte <= 0x39) {
      const length = Number(readUntil(0x3a /* : */));
      if (!Number.isSafeInteger(length) || position + length > data.length) fail();
      const value = data.subarray(position, position + length);
      position += length;
      return value;
    }
    return fail();
  };

  const value = parse(0);
  if (position !== data.length) fail();
  return value;
}

/** Encode en bencode (tests, calcul de l'empreinte `info`). */
export function bencode(value: BValue): Buffer {
  if (typeof value === 'number') return Buffer.from(`i${Math.trunc(value)}e`);
  if (Buffer.isBuffer(value)) return Buffer.concat([Buffer.from(`${value.length}:`), value]);
  if (Array.isArray(value))
    return Buffer.concat([Buffer.from('l'), ...value.map(bencode), Buffer.from('e')]);

  return Buffer.concat([
    Buffer.from('d'),
    ...Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .flatMap(([key, item]) => [bencode(Buffer.from(key)), bencode(item)]),
    Buffer.from('e'),
  ]);
}

export interface TorrentInfo {
  name: string;
  /** Empreinte SHA-1 du dictionnaire `info` (hex), identifiant du torrent. */
  infoHash: string;
  totalSize: number;
  /** Ordre du torrent : indice aria2 (à partir de 1) pour `select-file`. */
  files: Array<{ index: number; path: string; size: number }>;
}

const asDict = (value: BValue | undefined) =>
  value && typeof value === 'object' && !Buffer.isBuffer(value) && !Array.isArray(value)
    ? value
    : undefined;
const asText = (value: BValue | undefined) =>
  Buffer.isBuffer(value) ? value.toString('utf8') : undefined;
const asNumber = (value: BValue | undefined) =>
  typeof value === 'number' && value >= 0 ? value : undefined;

/** Lit un `.torrent` : nom, empreinte, fichiers (mono ou multi-fichiers). */
export function parseTorrent(data: Buffer): TorrentInfo {
  const root = asDict(bdecode(data));
  const info = asDict(root?.info);
  const name = asText(info?.['name.utf-8'] ?? info?.name);
  if (!root || !info || !name) throw new TorrentError('Fichier torrent invalide.');

  const files: TorrentInfo['files'] = [];
  const list = info.files;
  if (Array.isArray(list)) {
    list.forEach((entry, position) => {
      const file = asDict(entry);
      const size = asNumber(file?.length);
      const parts = file?.['path.utf-8'] ?? file?.path;
      if (!file || size === undefined || !Array.isArray(parts))
        throw new TorrentError('Fichier torrent invalide.');
      const segments = parts.map(asText);
      if (segments.some((segment) => segment === undefined))
        throw new TorrentError('Fichier torrent invalide.');
      files.push({ index: position + 1, path: [name, ...(segments as string[])].join('/'), size });
    });
  } else {
    const size = asNumber(info.length);
    if (size === undefined) throw new TorrentError('Fichier torrent invalide.');
    files.push({ index: 1, path: name, size });
  }

  return {
    name,
    infoHash: createHash('sha1').update(bencode(info)).digest('hex'),
    totalSize: files.reduce((sum, file) => sum + file.size, 0),
    files,
  };
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Empreinte d'un lien magnet (`xt=urn:btih:`), en hexadécimal (base32 converti). */
export function magnetInfoHash(uri: string): string | undefined {
  const match = /[?&]xt=urn:btih:([a-z0-9]+)/i.exec(uri);
  const hash = match?.[1];
  if (!hash) return undefined;
  if (/^[0-9a-f]{40}$/i.test(hash)) return hash.toLowerCase();
  if (!/^[a-z2-7]{32}$/i.test(hash)) return undefined;
  let bits = '';
  for (const char of hash.toUpperCase()) bits += BASE32.indexOf(char).toString(2).padStart(5, '0');
  let hex = '';
  for (let index = 0; index < 160; index += 4)
    hex += parseInt(bits.slice(index, index + 4), 2).toString(16);
  return hex;
}
