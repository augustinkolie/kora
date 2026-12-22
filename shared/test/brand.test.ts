import { describe, expect, it } from 'vitest';
import { brand } from '../src/brand';

describe('brand', () => {
  it('calcule des identifiants techniques valides', () => {
    expect(brand.id).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(brand.mediaScheme).toMatch(/^[a-z][a-z0-9+.-]*$/);
    expect(brand.appId).toMatch(/^[a-z0-9.]+$/);
    expect(brand.licenseKeyPrefix).toMatch(/^[A-Z0-9]+$/);
  });

  it('site et API : URLs provisoires qui ne pointent vers aucun domaine réel', () => {
    expect(new URL(brand.urls.website).hostname.endsWith('.invalid')).toBe(true);
    expect(new URL(brand.urls.api).hostname.endsWith('.invalid')).toBe(true);
  });

  it('manifeste des binaires : HTTPS, fichier embarqué du dépôt dérivé de l’identifiant', () => {
    const url = new URL(brand.urls.binariesManifest);
    expect(url.protocol).toBe('https:');
    expect(url.pathname).toMatch(
      new RegExp(
        `^/[^/]+/${brand.id}/main/backend/desktop-core/resources/binaries/manifest\\.json$`,
      ),
    );
  });

  it('miroir des binaires : releases du même dépôt', () => {
    const url = new URL(brand.urls.binariesMirror);
    expect(url.protocol).toBe('https:');
    expect(url.pathname).toMatch(new RegExp(`^/[^/]+/${brand.id}/releases/download/$`));
  });
});
