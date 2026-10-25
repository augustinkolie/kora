import { createServer, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';

export interface TestServer {
  url: (path: string) => string;
  /** Débuts de plage demandés (`Range: bytes=<start>-`), 0 pour une requête complète. */
  requestedStarts: number[];
  bytesSent: () => number;
  /** Coupe le réseau : connexions en cours fermées, nouvelles refusées. */
  goOffline: () => void;
  goOnline: () => void;
  close: () => Promise<void>;
}

export interface TestServerOptions {
  files: Record<string, Buffer>;
  /** Octets envoyés par tranche et délai entre tranches : simule une connexion lente. */
  chunkSize?: number;
  chunkDelayMs?: number;
}

/**
 * Serveur HTTP local gérant les plages (reprise d'aria2), à débit limité,
 * capable de simuler une coupure réseau.
 */
export async function startTestServer({
  files,
  chunkSize = 16 * 1024,
  chunkDelayMs = 10,
}: TestServerOptions): Promise<TestServer> {
  const sockets = new Set<Socket>();
  const requestedStarts: number[] = [];
  let sent = 0;
  let offline = false;

  const server: Server = createServer((req, res) => {
    const body = files[req.url ?? ''];
    if (!body) {
      res.writeHead(404).end();
      return;
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    const start = range ? Number(range[1]) : 0;
    const end = range && range[2] ? Number(range[2]) : body.length - 1;
    requestedStarts.push(start);
    if (req.method === 'HEAD') {
      res.writeHead(200, { 'Content-Length': body.length, 'Accept-Ranges': 'bytes' }).end();
      return;
    }
    res.writeHead(range ? 206 : 200, {
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Content-Type': 'application/octet-stream',
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${body.length}` } : {}),
    });
    let position = start;
    const pump = () => {
      if (res.destroyed) return;
      if (position > end) {
        res.end();
        return;
      }
      const chunk = body.subarray(position, Math.min(position + chunkSize, end + 1));
      position += chunk.length;
      sent += chunk.length;
      res.write(chunk);
      setTimeout(pump, chunkDelayMs);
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
