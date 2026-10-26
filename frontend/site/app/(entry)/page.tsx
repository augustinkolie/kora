import { brand } from '@app/shared/brand';
import type { Metadata } from 'next';
import styles from '../../components/site.module.css';
import { dictionary } from '../../lib/i18n';

export const metadata: Metadata = {
  metadataBase: new URL(brand.urls.website),
  title: brand.productName,
  alternates: { canonical: '/fr/', languages: { fr: '/fr/', en: '/en/' } },
  icons: { icon: '/icon.png' },
};

/** Langue du navigateur : anglais si elle est préférée, français sinon (et sans JavaScript). */
const pick = `location.replace(/^en\b/i.test(navigator.language) ? '/en/' : '/fr/');`;

/** Sans JavaScript : français après une seconde. */
const fallback = '1; url=/fr/';

export default function Entry() {
  return (
    <>
      <meta httpEquiv="refresh" content={fallback} />
      <script dangerouslySetInnerHTML={{ __html: pick }} />
      <main className={styles.entry}>
        <a href="/fr/" hrefLang="fr" lang="fr">
          {dictionary('en').nav.otherLanguage}
        </a>
        <a href="/en/" hrefLang="en" lang="en">
          {dictionary('fr').nav.otherLanguage}
        </a>
      </main>
    </>
  );
}
