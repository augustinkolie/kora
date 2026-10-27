import { Shell } from '../../../components/Shell';
import styles from '../../../components/site.module.css';
import { dictionary, format } from '../../../lib/i18n';
import { pageMetadata } from '../../../lib/metadata';
import { pageLang, type PageProps } from '../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'extension');
}

/** Guide de l'extension (§12) : ce qu'elle fait, installation, association, vie privée. */
export default async function Extension({ params }: PageProps) {
  const lang = await pageLang(params);
  const t = dictionary(lang).extension;
  const list = (items: string[]) => items.map((item) => <li key={item}>{format(item, lang)}</li>);
  return (
    <Shell lang={lang} page="extension">
      <section className={styles.section}>
        <h1 className={styles.pageTitle}>{t.title}</h1>
        <p className={styles.lead}>{format(t.lead, lang)}</p>
      </section>
      <section className={styles.section} aria-labelledby="how">
        <h2 id="how" className={styles.sectionTitle}>
          {t.howTitle}
        </h2>
        <ul className={styles.list}>{list(t.how)}</ul>
      </section>
      <section className={styles.section} aria-labelledby="install">
        <h2 id="install" className={styles.sectionTitle}>
          {t.installTitle}
        </h2>
        <div className={styles.grid}>
          <article className={styles.card}>
            <h3>{t.chromiumTitle}</h3>
            <ol className={styles.steps}>{list(t.chromium)}</ol>
          </article>
          <article className={styles.card}>
            <h3>{t.firefoxTitle}</h3>
            <ol className={styles.steps}>{list(t.firefox)}</ol>
            <p>{t.firefoxNote}</p>
          </article>
        </div>
      </section>
      <section className={styles.section} aria-labelledby="pair">
        <h2 id="pair" className={styles.sectionTitle}>
          {t.pairTitle}
        </h2>
        <ol className={styles.steps}>{list(t.pair)}</ol>
      </section>
      <section className={styles.section} aria-labelledby="privacy">
        <h2 id="privacy" className={styles.sectionTitle}>
          {t.privacyTitle}
        </h2>
        <ul className={styles.list}>{list(t.privacy)}</ul>
        <p className={styles.notice}>{format(t.meanwhile, lang)}</p>
      </section>
    </Shell>
  );
}
