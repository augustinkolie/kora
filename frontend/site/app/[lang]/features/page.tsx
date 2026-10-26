import { Shell } from '../../../components/Shell';
import styles from '../../../components/site.module.css';
import { dictionary, format } from '../../../lib/i18n';
import { pageMetadata } from '../../../lib/metadata';
import { pageLang, type PageProps } from '../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'features');
}

export default async function Features({ params }: PageProps) {
  const lang = await pageLang(params);
  const t = dictionary(lang);
  return (
    <Shell lang={lang} page="features">
      <section className={styles.section}>
        <h1 className={styles.pageTitle}>{t.features.title}</h1>
        <p className={styles.lead}>{format(t.features.lead, lang)}</p>
      </section>
      <section className={styles.section}>
        <div className={styles.grid}>
          {t.modules.map((module) => (
            <article key={module.id} className={styles.card}>
              <div className={styles.cardHeader}>
                <h2 className={styles.sectionTitle}>{module.name}</h2>
                <span className={`${styles.tag} ${module.available ? styles.tagAvailable : ''}`}>
                  {module.available ? t.common.available : t.common.soon}
                </span>
              </div>
              <p>{module.text}</p>
              {module.details.length > 0 ? (
                <ul className={styles.list}>
                  {module.details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              ) : null}
              {module.engine ? (
                <p className={styles.muted}>
                  {format(t.features.engine, lang, { engine: module.engine })}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      </section>
      <section className={styles.section} aria-labelledby="resilience">
        <h2 id="resilience" className={styles.sectionTitle}>
          {t.features.resilienceTitle}
        </h2>
        <ul className={styles.list}>
          {t.features.resilience.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}
