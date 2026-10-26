import { Shell } from '../../components/Shell';
import { BogolanPattern } from '../../components/BogolanPattern';
import styles from '../../components/site.module.css';
import { dictionary, format, href } from '../../lib/i18n';
import { pageMetadata } from '../../lib/metadata';
import { pageLang, type PageProps } from '../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'home');
}

export default async function Home({ params }: PageProps) {
  const lang = await pageLang(params);
  const t = dictionary(lang);
  return (
    <Shell lang={lang} page="home">
      <section className={styles.hero}>
        <div className={styles.heroText}>
          <p className={styles.eyebrow}>{t.home.eyebrow}</p>
          <h1 className={styles.title}>{t.home.title}</h1>
          <p className={styles.lead}>{format(t.home.lead, lang)}</p>
          <div className={styles.actions}>
            <a className={`${styles.button} ${styles.primary}`} href={href(lang, 'download')}>
              {format(t.home.primary, lang)}
            </a>
            <a className={styles.button} href={href(lang, 'pricing')}>
              {t.home.secondary}
            </a>
          </div>
        </div>
        <div className={styles.heroArt} aria-hidden="true">
          <BogolanPattern id="hero-pattern" scale={4} />
          <img src="/icon.png" alt="" width={128} height={128} />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="highlights">
        <h2 id="highlights" className={styles.sectionTitle}>
          {t.home.highlightsTitle}
        </h2>
        <div className={styles.grid}>
          {t.home.highlights.map((item) => (
            <article key={item.title} className={styles.card}>
              <span className={styles.marker} aria-hidden="true" />
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="modules">
        <div>
          <h2 id="modules" className={styles.sectionTitle}>
            {t.home.modulesTitle}
          </h2>
          <p className={styles.muted}>{t.home.modulesLead}</p>
        </div>
        <div className={styles.grid}>
          {t.modules
            .filter((module) => module.available)
            .map((module) => (
              <article key={module.id} className={styles.card}>
                <h3>{module.name}</h3>
                <p>{module.text}</p>
              </article>
            ))}
        </div>
        <p>
          <a href={href(lang, 'features')}>{t.home.modulesLink}</a>
        </p>
      </section>

      <section className={styles.section}>
        <div className={styles.band}>
          <div>
            <h2 className={styles.sectionTitle}>{t.home.proTitle}</h2>
            <p className={styles.muted}>{format(t.home.proText, lang)}</p>
          </div>
          <a className={styles.button} href={href(lang, 'pricing')}>
            {t.home.proLink}
          </a>
        </div>
      </section>
    </Shell>
  );
}
