import type { ReactNode } from 'react';
import { dictionary, type Lang } from '../lib/i18n';
import { pageHref, type PageKey } from '../lib/metadata';
import { Footer } from './Footer';
import { Header } from './Header';
import styles from './site.module.css';

/** En-tête, contenu et pied de page ; la page connaît son adresse dans l'autre langue. */
export function Shell({
  lang,
  page,
  children,
}: {
  lang: Lang;
  page: PageKey;
  children: ReactNode;
}) {
  const other = lang === 'fr' ? 'en' : 'fr';
  return (
    <>
      <a className={styles.skip} href="#content">
        {dictionary(lang).nav.skip}
      </a>
      <Header lang={lang} other={other} otherHref={pageHref(other, page)} />
      <main id="content" className={styles.main}>
        {children}
      </main>
      <Footer lang={lang} />
    </>
  );
}
