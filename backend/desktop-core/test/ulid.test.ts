import { describe, expect, it } from 'vitest';
import { ulid } from '../src/core/ulid';

describe('ulid', () => {
  it('26 caractères en base 32 de Crockford', () => {
    expect(ulid()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it('l’ordre alphabétique suit l’ordre de création, même dans la même milliseconde', () => {
    const ids = Array.from({ length: 1000 }, () => ulid(1_700_000_000_000));
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('les 10 premiers caractères encodent l’horodatage', () => {
    expect(ulid(0).slice(0, 10)).toBe('0000000000');
    expect(ulid(1_700_000_000_001) > ulid(1_700_000_000_000)).toBe(true);
  });
});
