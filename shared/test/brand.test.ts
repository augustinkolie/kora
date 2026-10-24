import { describe, expect, it } from 'vitest';
import { brand } from '../src/brand';

describe('brand', () => {
  it('calcule des identifiants techniques valides', () => {
    expect(brand.id).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(brand.mediaScheme).toMatch(/^[a-z][a-z0-9+.-]*$/);
    expect(brand.appId).toMatch(/^[a-z0-9.]+$/);
    expect(brand.licenseKeyPrefix).toMatch(/^[A-Z0-9]+$/);
  });

  it('les URLs provisoires ne pointent vers aucun domaine réel', () => {
    for (const url of Object.values(brand.urls)) {
      expect(new URL(url).hostname.endsWith('.invalid')).toBe(true);
    }
  });
});
