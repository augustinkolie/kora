// Génère l'icône de l'application (PNG 512 × 512) : losange latérite sur fond charbon,
// trois aplats, aucun dégradé. Encodeur PNG minimal, sans dépendance.
// Sorties (versionnées) : icône de l'application, du site vitrine et de l'extension (même image).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const SIZE = 512;
// Couleurs des tokens (frontend/design-system/tokens.css) : --bg, --accent, --text.
const BG = [0x15, 0x12, 0x0f];
const ACCENT = [0xd2, 0x60, 0x3f];
const ECRU = [0xf2, 0xeb, 0xe1];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outputs = [
  join(root, 'backend', 'desktop-core', 'resources', 'icons', 'icon.png'),
  join(root, 'frontend', 'site', 'public', 'icon.png'),
  join(root, 'frontend', 'browser-extension', 'src', 'icon.png'),
];

/** Couleur du pixel (x, y), ou null pour la transparence (coins arrondis). */
function pixel(x, y) {
  const c = SIZE / 2;
  const radius = 96;
  // Carré aux coins arrondis.
  const dx = Math.max(radius - x, 0, x - (SIZE - 1 - radius));
  const dy = Math.max(radius - y, 0, y - (SIZE - 1 - radius));
  if (dx * dx + dy * dy > radius * radius) return null;
  // Grand losange latérite.
  const d = Math.abs(x - c) + Math.abs(y - c);
  if (d <= 176) {
    // Losange intérieur écru, puis cœur latérite : rappel du motif du rail.
    if (d <= 78 && d > 40) return ECRU;
    return ACCENT;
  }
  // Bande de chevrons écrus en bas, inspirée du tissage.
  if (y >= 440 && y < 456) {
    const phase = (x + (y - 440) * 2) % 48;
    if (phase < 10) return ECRU;
  }
  return BG;
}

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y += 1) {
  const row = y * (SIZE * 4 + 1);
  raw[row] = 0; // filtre : aucun
  for (let x = 0; x < SIZE; x += 1) {
    const color = pixel(x, y);
    const offset = row + 1 + x * 4;
    if (color) {
      raw[offset] = color[0];
      raw[offset + 1] = color[1];
      raw[offset + 2] = color[2];
      raw[offset + 3] = 255;
    }
  }
}

const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8; // profondeur
header[9] = 6; // RGBA

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

for (const out of outputs) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, png);
  console.log(`Icône générée : ${out} (${png.length} octets)`);
}
