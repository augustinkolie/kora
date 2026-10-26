import { brand } from '@app/shared/brand';
import type { Metadata } from 'next';
import { dictionary, format, href, languages, type Lang } from './i18n';

export type PageKey = Exclude<keyof ReturnType<typeof dictionary>['meta'], 'locale'>;

/** Adresse de la page dans l'arborescence du site (`''` : accueil). */
const paths: Record<PageKey, string> = {
  home: '',
  features: 'features',
  download: 'download',
  pricing: 'pricing',
  checkout: 'checkout',
  done: 'checkout/done',
  recover: 'recover',
  extension: 'extension',
  privacy: 'privacy',
  terms: 'terms',
  contact: 'contact',
};

/** Titre, description, adresse canonique et versions linguistiques (`hreflang`) d'une page. */
export function pageMetadata(lang: Lang, page: PageKey, index = true): Metadata {
  const meta = dictionary(lang).meta;
  const title = format(meta[page].title, lang);
  const description = format(meta[page].description, lang);
  return {
    metadataBase: new URL(brand.urls.website),
    title,
    description,
    alternates: {
      canonical: href(lang, paths[page]),
      languages: Object.fromEntries(languages.map((code) => [code, href(code, paths[page])])),
    },
    openGraph: {
      title,
      description,
      siteName: brand.productName,
      locale: meta.locale,
      type: 'website',
      url: href(lang, paths[page]),
    },
    robots: index ? undefined : { index: false },
    icons: { icon: '/icon.png', apple: '/icon.png' },
  };
}

export const sitePaths = Object.values(paths);

/** Adresse d'une page du site dans une langue. */
export function pageHref(lang: Lang, page: PageKey): string {
  return href(lang, paths[page]);
}
