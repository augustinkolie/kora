import { brand } from '@app/shared/brand';
import { proPrice } from '@app/shared/entitlements';
import { en } from '../content/en';
import { fr, type Dictionary } from '../content/fr';

export const languages = ['fr', 'en'] as const;
export type Lang = (typeof languages)[number];

const dictionaries: Record<Lang, Dictionary> = { fr, en };

export function isLang(value: string): value is Lang {
  return (languages as readonly string[]).includes(value);
}

export function dictionary(lang: Lang): Dictionary {
  return dictionaries[lang];
}

/** « 75 000 GNF » dans la langue de la page. */
export function formatPrice(lang: Lang): string {
  return `${new Intl.NumberFormat(lang).format(proPrice.amount)} ${proPrice.currency}`;
}

/**
 * Remplace `{clé}` dans un texte. `{name}`, `{price}` et `{email}` sont toujours disponibles :
 * le nom du produit n'apparaît que dans `brand.ts`.
 */
export function format(text: string, lang: Lang, values: Record<string, string | number> = {}) {
  const all: Record<string, string | number> = {
    name: brand.productName,
    price: formatPrice(lang),
    email: brand.contactEmail,
    ...values,
  };
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in all ? String(all[key]) : match,
  );
}

/** Adresse d'une page dans une langue : `/fr/pricing/`. */
export function href(lang: Lang, page = ''): string {
  return `/${lang}/${page ? `${page}/` : ''}`;
}
