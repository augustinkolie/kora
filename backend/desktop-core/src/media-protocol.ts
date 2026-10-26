import { brand } from '@app/shared';
import { protocol } from 'electron';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { Logger } from './core/logger';
import { mediaType, parseRange } from './core/trimmer/range';
import type { MediaRegistry } from './core/trimmer/registry';

/**
 * Déclare le schéma `<id>-media` avant le démarrage d'Electron : schéma standard et sécurisé,
 * lecture en flux (lecteur `<video>`). À appeler avant `app.whenReady()`.
 */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: brand.mediaScheme,
      privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true },
    },
  ]);
}

/**
 * Sert les adresses `<id>-media://` délivrées par le registre (§7.4) : fichier accordé ou
 * miniature du cache, lecture par plages (réponse 206). Toute autre adresse : 404.
 */
export function handleMediaProtocol(registry: MediaRegistry, logger?: Logger): void {
  protocol.handle(brand.mediaScheme, async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405 });
    }
    const path = registry.resolve(request.url);
    if (!path) return new Response(null, { status: 404 });
    let size: number;
    try {
      const info = await stat(path);
      if (!info.isFile()) return new Response(null, { status: 404 });
      size = info.size;
    } catch {
      return new Response(null, { status: 404 });
    }
    const range = parseRange(request.headers.get('range'), size);
    if (range === 'invalid') {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? size - 1;
    const headers: Record<string, string> = {
      'Content-Type': mediaType(path),
      'Content-Length': String(size === 0 ? 0 : end - start + 1),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
    };
    if (request.method === 'HEAD' || size === 0) {
      return new Response(null, { status: range ? 206 : 200, headers });
    }
    const stream = createReadStream(path, { start, end });
    stream.on('error', (error) => logger?.warn('Lecture du média interrompue', { error }));
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: range ? 206 : 200,
      headers,
    });
  });
}
