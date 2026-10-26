import { brand } from '@app/shared/brand';
import { describe, expect, it } from 'vitest';
import { en } from '../content/en';
import { fr } from '../content/fr';
import { format, formatPrice, href } from '../lib/i18n';

/** Chemins de toutes les chaînes d'un dictionnaire, pour comparer les deux langues. */
function paths(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') return [prefix];
  if (Array.isArray(value))
    return [
      `${prefix}[${value.length}]`,
      ...value.flatMap((item, i) => paths(item, `${prefix}[${i}]`)),
    ];
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) =>
      paths(item, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [prefix];
}

const strings = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : value && typeof value === 'object'
      ? Object.values(value).flatMap(strings)
      : [];

describe('textes du site', () => {
  it('français et anglais : mêmes clés, mêmes listes (même nombre d’éléments)', () => {
    expect(paths(en)).toEqual(paths(fr));
  });

  it('aucun nom de produit en dur (calculé depuis brand.ts) ni gabarit inconnu', () => {
    const known = /\{(name|price|email|year|count|engine|system|version|size|value|terms)\}/g;
    for (const text of [...strings(fr), ...strings(en)]) {
      expect(text).not.toContain(brand.productName);
      expect(text.replace(known, '')).not.toMatch(/\{\w+\}/);
    }
  });

  it('gabarits : nom, prix dans la langue, adresse de contact ; adresses des pages', () => {
    expect(format('{name} {email}', 'fr')).toBe(`${brand.productName} ${brand.contactEmail}`);
    expect(formatPrice('fr').replace(/\s/g, ' ')).toBe('75 000 GNF');
    expect(formatPrice('en')).toBe('75,000 GNF');
    expect(format('{count} par mois', 'fr', { count: 15 })).toBe('15 par mois');
    expect(href('en', 'pricing')).toBe('/en/pricing/');
    expect(href('fr')).toBe('/fr/');
  });
});
