// Sert le site construit (`out/`) en local, comme le ferait un hébergeur statique :
// `/fr/pricing/` → `out/fr/pricing/index.html`, 404 sinon, textes compressés (brotli ou gzip) comme
// chez tout hébergeur. Port : PORT (3400 par défaut).
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../out/', import.meta.url));
const port = Number(process.env.PORT ?? 3400);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
const compressible = new Set(['.html', '.js', '.css', '.json', '.txt', '.xml', '.svg']);

function resolve(url) {
  const path = normalize(decodeURIComponent(new URL(url, 'http://local').pathname));
  let file = join(root, path);
  // `root` se termine par un séparateur : aucun chemin ne sort du dossier construit.
  if (!file.startsWith(root)) return null;
  try {
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    statSync(file);
    return file;
  } catch {
    return null;
  }
}

createServer((req, res) => {
  const file = resolve(req.url ?? '/');
  const status = file ? 200 : 404;
  const target = file ?? join(root, '404.html');
  let body = readFileSync(target);
  const headers = {
    'Content-Type': types[extname(target)] ?? 'application/octet-stream',
    'Cache-Control': target.includes(`${sep}_next${sep}static${sep}`)
      ? 'public, max-age=31536000, immutable'
      : 'no-cache',
    Vary: 'Accept-Encoding',
  };
  const accepted = String(req.headers['accept-encoding'] ?? '')
    .split(',')
    .map((value) => value.trim().split(';')[0]);
  if (compressible.has(extname(target))) {
    if (accepted.includes('br')) {
      body = brotliCompressSync(body);
      headers['Content-Encoding'] = 'br';
    } else if (accepted.includes('gzip')) {
      body = gzipSync(body);
      headers['Content-Encoding'] = 'gzip';
    }
  }
  res.writeHead(status, headers);
  res.end(body);
}).listen(port, '127.0.0.1', () => {
  console.log(`Site servi sur http://127.0.0.1:${port}/`);
});
