import { describe, expect, it } from 'vitest';
import { modules } from '../src/app/modules';
import en from '../src/i18n/en.json';
import fr from '../src/i18n/fr.json';

function keys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    keys(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe('traductions', () => {
  it('le français et l’anglais ont exactement les mêmes clés', () => {
    expect(keys(en).sort()).toEqual(keys(fr).sort());
  });

  it('aucune traduction vide', () => {
    for (const [lang, resource] of Object.entries({ fr, en })) {
      const empty = keys(resource).filter((key) => {
        const value = key
          .split('.')
          .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], resource);
        return typeof value !== 'string' || value.trim() === '';
      });
      expect(empty, lang).toEqual([]);
    }
  });

  it('chaque module a un libellé et une description', () => {
    for (const module of modules) {
      expect(fr.modules[module.id].label).toBeTruthy();
      expect(fr.modules[module.id].description).toBeTruthy();
    }
  });
});
