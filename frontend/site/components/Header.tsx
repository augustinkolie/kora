import { brand } from '@app/shared/brand';
import { dictionary, format, href, type Lang } from '../lib/i18n';
import { LanguageSwitch } from './LanguageSwitch';
import styles from './site.module.css';

export function Header({ lang, other, otherHref }: { lang: Lang; other: Lang; otherHref: string }) {
  const t = dictionary(lang);
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <a className={styles.logo} href={href(lang)}>
          <img src="/icon.png" alt="" width={28} height={28} />
          <span>{brand.productName}</span>
        </a>
        <nav className={styles.nav} aria-label={t.nav.label}>
          <a className={styles.navLink} href={href(lang, 'features')}>
            {t.nav.features}
          </a>
          <a className={styles.navLink} href={href(lang, 'pricing')}>
            {t.nav.pricing}
          </a>
          <a className={styles.navLink} href={href(lang, 'download')}>
            {t.nav.download}
          </a>
        </nav>
        <div className={styles.headerEnd}>
          <LanguageSwitch other={other} href={otherHref} label={t.nav.otherLanguage} />
          <a
            className={`${styles.button} ${styles.primary} ${styles.small}`}
            href={href(lang, 'download')}
          >
            {format(t.home.primary, lang)}
          </a>
        </div>
      </div>
    </header>
  );
}
