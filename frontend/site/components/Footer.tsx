import { brand } from '@app/shared/brand';
import { dictionary, format, href, type Lang } from '../lib/i18n';
import styles from './site.module.css';

export function Footer({ lang }: { lang: Lang }) {
  const t = dictionary(lang);
  const columns = [
    {
      title: t.footer.product,
      links: [
        [t.nav.features, 'features'],
        [t.nav.pricing, 'pricing'],
        [t.nav.download, 'download'],
      ],
    },
    {
      title: t.footer.help,
      links: [
        [t.footer.recover, 'recover'],
        [t.footer.extension, 'extension'],
        [t.footer.contact, 'contact'],
      ],
    },
    {
      title: t.footer.legal,
      links: [
        [t.footer.privacy, 'privacy'],
        [t.footer.terms, 'terms'],
      ],
    },
  ];
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <div className={styles.footerBrand}>
          <a className={styles.logo} href={href(lang)}>
            <img src="/icon.png" alt="" width={24} height={24} />
            <span>{brand.productName}</span>
          </a>
          <p>{t.footer.tagline}</p>
        </div>
        {columns.map((column) => (
          <div key={column.title} className={styles.footerColumn}>
            <h2>{column.title}</h2>
            <ul>
              {column.links.map(([label, page]) => (
                <li key={page}>
                  <a className={styles.footerLink} href={href(lang, page)}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className={styles.copyright}>
        {format(t.footer.rights, lang, { year: new Date().getFullYear() })}
      </p>
    </footer>
  );
}
