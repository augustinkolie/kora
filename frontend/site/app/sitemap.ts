import { brand } from '@app/shared/brand';
import type { MetadataRoute } from 'next';
import { href, languages } from '../lib/i18n';
import { sitePaths } from '../lib/metadata';

export const dynamic = 'force-static';

/** Toutes les pages publiques, dans les deux langues (sauf la page de retour du paiement). */
export default function sitemap(): MetadataRoute.Sitemap {
  return sitePaths
    .filter((path) => path !== 'checkout/done')
    .map((path) => ({
      url: new URL(href('fr', path), brand.urls.website).href,
      alternates: {
        languages: Object.fromEntries(
          languages.map((lang) => [lang, new URL(href(lang, path), brand.urls.website).href]),
        ),
      },
    }));
}
