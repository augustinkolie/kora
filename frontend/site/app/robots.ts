import { brand } from '@app/shared/brand';
import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/fr/checkout/done/', '/en/checkout/done/'] },
    sitemap: new URL('/sitemap.xml', brand.urls.website).href,
  };
}
