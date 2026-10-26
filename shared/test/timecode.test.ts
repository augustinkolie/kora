import { describe, expect, it } from 'vitest';
import { formatTimecode, parseTimecode } from '../src/timecode.ts';

describe('codes temporels', () => {
  it('formatage au centième, heures seulement si nécessaires', () => {
    expect(formatTimecode(0)).toBe('00:00.00');
    expect(formatTimecode(65.456)).toBe('01:05.46');
    expect(formatTimecode(3723.4)).toBe('1:02:03.40');
    expect(formatTimecode(-3)).toBe('00:00.00');
  });

  it('saisie : h:mm:ss.cc, mm:ss.cc, secondes, virgule décimale', () => {
    expect(parseTimecode('1:02:03.45')).toBe(3723.45);
    expect(parseTimecode('2:03.4')).toBe(123.4);
    expect(parseTimecode(' 123,45 ')).toBe(123.45);
    expect(parseTimecode('90')).toBe(90);
  });

  it('saisies invalides refusées', () => {
    for (const text of ['', 'abc', '1:75', '1:61:00', '-3', '1::2']) {
      expect(parseTimecode(text), text).toBeUndefined();
    }
  });

  it('aller-retour', () => {
    for (const value of [0, 0.01, 59.99, 600, 3599.99, 3600, 7322.5]) {
      expect(parseTimecode(formatTimecode(value))).toBe(value);
    }
  });
});
