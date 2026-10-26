import styles from './site.module.css';

/** Même page dans l'autre langue (adresses identiques sous `/fr/` et `/en/`), sans JavaScript. */
export function LanguageSwitch({
  other,
  href,
  label,
}: {
  other: 'fr' | 'en';
  href: string;
  label: string;
}) {
  return (
    <a className={styles.language} href={href} hrefLang={other} lang={other}>
      <span aria-hidden="true">{other.toUpperCase()}</span>
      <span className={styles.visuallyHidden}>{label}</span>
    </a>
  );
}
