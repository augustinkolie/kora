import { describe, expect, it } from 'vitest';
import { formatBytes, formatDuration, formatSpeed } from '../src/lib/format';

const NBSP = '\u00a0';
const s = (value: string) => value.replaceAll(' ', NBSP);

describe('formats (§9.6)', () => {
  it('tailles en français avec virgule décimale', () => {
    expect(formatBytes(640 * 1024 * 1024)).toBe(s('640 Mo'));
    expect(formatBytes(1.2 * 1024 ** 3)).toBe(s('1,2 Go'));
    expect(formatBytes(83 * 1024 * 1024)).toBe(s('83 Mo'));
    expect(formatBytes(512)).toBe(s('512 o'));
    expect(formatBytes(0)).toBe(s('0 o'));
  });

  it('tailles en anglais', () => {
    expect(formatBytes(1.5 * 1024 ** 2, 'en')).toBe(s('1.5 MB'));
  });

  it('valeurs invalides', () => {
    expect(formatBytes(-1)).toBe('—');
    expect(formatBytes(Number.NaN)).toBe('—');
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('—');
  });

  it('vitesse', () => {
    expect(formatSpeed(1.2 * 1024 * 1024)).toBe(s('1,2 Mo/s'));
  });

  it('durées', () => {
    expect(formatDuration(45)).toBe(s('45 s'));
    expect(formatDuration(200)).toBe(s('3 min 20 s'));
    expect(formatDuration(3900)).toBe(s('1 h 05 min'));
  });
});
