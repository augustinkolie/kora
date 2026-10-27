import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';

/** Contenu servi : un tampon, ou un contenu généré à la volée (fichiers de plusieurs Go). */
export interface Body {
  size: number;
  read: (start: number, end: number) => Buffer;
}

export const bufferBody = (data: Buffer): Body => ({
  size: data.length,
  read: (start, end) => data.subarray(start, end),
});

/** Octet déterministe à la position `i` (vérifiable sans stocker le fichier). */
export const patternByte = (i: number) => (Math.imul(i, 2654435761) >>> 24) & 0xff;

/** Contenu déterministe de `size` octets, généré par morceaux. */
export function patternBody(size: number): Body {
  return {
    size,
    read: (start, end) => {
      const chunk = Buffer.allocUnsafe(end - start);
      for (let index = 0; index < chunk.length; index += 1)
        chunk[index] = patternByte(start + index);
      return chunk;
    },
  };
}

export interface TestServer {
  url: (path: string) => string;
  /** Débuts de plage demandés (`Range: bytes=<start>-`), 0 pour une requête complète. */
  requestedStarts: number[];
  /** Chemins demandés, dans l'ordre. */
  requestedPaths: string[];
  bytesSent: () => number;
  /** Coupe le réseau : connexions en cours fermées, nouvelles refusées. */
  goOffline: () => void;
  goOnline: () => void;
  close: () => Promise<void>;
}

export interface TestServerOptions {
  files: Record<string, Buffer | Body>;
  /** Contenu des chemins absents de `files` (ex. 1 000 liens distincts). */
  fallback?: (path: string) => Body | undefined;
  /** Octets envoyés par tranche et délai entre tranches : simule une connexion lente. 0 = aussi vite que possible. */
  chunkSize?: number;
  chunkDelayMs?: number;
  /** Type MIME par chemin (manifestes DASH, flux RSS) ; sinon `application/octet-stream`. */
  contentTypes?: Record<string, string>;
  /** Refus (403) d'une requête selon ses en-têtes : lecteur qui vérifie le Referer. */
  authorize?: (path: string, headers: IncomingHttpHeaders) => boolean;
}

/**
 * Serveur HTTP local gérant les plages (reprise d'aria2), à débit limité ou non,
 * capable de simuler une coupure réseau.
 */
export async function startTestServer({
  files,
  fallback,
  chunkSize = 16 * 1024,
  chunkDelayMs = 10,
  contentTypes = {},
  authorize,
}: TestServerOptions): Promise<TestServer> {
  const sockets = new Set<Socket>();
  const requestedStarts: number[] = [];
  const requestedPaths: string[] = [];
  let sent = 0;
  let offline = false;

  const bodyFor = (path: string): Body | undefined => {
    const entry = files[path];
    if (entry) return Buffer.isBuffer(entry) ? bufferBody(entry) : entry;
    return fallback?.(path);
  };

  const server: Server = createServer((req, res) => {
    requestedPaths.push(req.url ?? '');
    if (authorize && !authorize(req.url ?? '', req.headers)) {
      res.writeHead(403).end();
      return;
    }
    const body = bodyFor(req.url ?? '');
    if (!body) {
      res.writeHead(404).end();
      return;
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    const start = range ? Number(range[1]) : 0;
    const end = range && range[2] ? Number(range[2]) : body.size - 1;
    requestedStarts.push(start);
    if (req.method === 'HEAD') {
      res.writeHead(200, { 'Content-Length': body.size, 'Accept-Ranges': 'bytes' }).end();
      return;
    }
    res.writeHead(range ? 206 : 200, {
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentTypes[req.url ?? ''] ?? 'application/octet-stream',
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${body.size}` } : {}),
    });
    let position = start;
    const step = chunkDelayMs === 0 ? Math.max(chunkSize, 256 * 1024) : chunkSize;
    const pump = () => {
      if (res.destroyed) return;
      if (position > end) {
        res.end();
        return;
      }
      const chunk = body.read(position, Math.min(position + step, end + 1));
      position += chunk.length;
      sent += chunk.length;
      const flowing = res.write(chunk);
      if (chunkDelayMs > 0) setTimeout(pump, chunkDelayMs);
      else if (flowing) setImmediate(pump);
      else res.once('drain', pump);
    };
    pump();
  });

  server.on('connection', (socket) => {
    if (offline) {
      socket.destroy();
      return;
    }
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: (path) => `http://127.0.0.1:${port}${path}`,
    requestedStarts,
    requestedPaths,
    bytesSent: () => sent,
    goOffline: () => {
      offline = true;
      for (const socket of sockets) socket.destroy();
    },
    goOnline: () => {
      offline = false;
    },
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
