import { Shell } from '../../../components/Shell';
import styles from '../../../components/site.module.css';
import { dictionary, format } from '../../../lib/i18n';
import { pageMetadata } from '../../../lib/metadata';
import { pageLang, type PageProps } from '../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'extension');
}

/** Guide de l'extension (§12) : l'extension arrive en Phase 10, la page dit ce qui existe. */
export default async function Extension({ params }: PageProps) {
  const lang = await pageLang(params);
  const t = dictionary(lang);
  return (
    <Shell lang={lang} page="extension">
      <section className={styles.section}>
        <h1 className={styles.pageTitle}>{t.extension.title}</h1>
        <p className={styles.lead}>{format(t.extension.lead, lang)}</p>
      </section>
      <section className={styles.section} aria-labelledby="how">
        <h2 id="how" className={styles.sectionTitle}>
          {t.extension.howTitle}
        </h2>
        <ul className={styles.list}>
          {t.extension.how.map((item) => (
            <li key={item}>{format(item, lang)}</li>
          ))}
        </ul>
        <p className={styles.notice}>{format(t.extension.meanwhile, lang)}</p>
      </section>
    </Shell>
  );
}
