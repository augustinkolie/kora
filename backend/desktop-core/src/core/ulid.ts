import { randomBytes } from 'node:crypto';

// Base32 de Crockford : sans I, L, O, U (aucune confusion à la lecture).
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

let lastTime = -1;
let lastRandom: number[] = [];

function encodeTime(now: number): string {
  let time = '';
  let remaining = now;
  for (let index = 0; index < 10; index += 1) {
    time = ALPHABET[remaining % 32] + time;
    remaining = Math.floor(remaining / 32);
  }
  return time;
}

/** Incrémente la partie aléatoire (16 chiffres en base 32) : ordre garanti dans la même ms. */
function increment(digits: number[]): number[] {
  const next = [...digits];
  for (let index = next.length - 1; index >= 0; index -= 1) {
    if ((next[index] ?? 0) < 31) {
      next[index] = (next[index] ?? 0) + 1;
      return next;
    }
    next[index] = 0;
  }
  return next;
}

/**
 * ULID monotone (26 caractères) : 48 bits d'horodatage puis 80 bits aléatoires, incrémentés
 * si plusieurs identifiants sont créés dans la même milliseconde. L'ordre alphabétique suit
 * donc toujours l'ordre de création.
 */
export function ulid(now: number = Date.now()): string {
  if (now === lastTime) {
    lastRandom = increment(lastRandom);
  } else {
    lastTime = now;
    lastRandom = [...randomBytes(16)].map((byte) => byte % 32);
  }
  return encodeTime(now) + lastRandom.map((digit) => ALPHABET[digit]).join('');
}
