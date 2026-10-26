import { Shell } from '../../../../components/Shell';
import styles from '../../../../components/site.module.css';
import { dictionary, format, href } from '../../../../lib/i18n';
import { pageMetadata } from '../../../../lib/metadata';
import { pageLang, type PageProps } from '../../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'done', false);
}

/** Retour de la page de paiement : la clé est envoyée par e-mail dès la confirmation. */
export default async function CheckoutDone({ params }: PageProps) {
  const lang = await pageLang(params);
  const t = dictionary(lang);
  return (
    <Shell lang={lang} page="done">
      <section className={styles.section}>
        <h1 className={styles.pageTitle}>{t.done.title}</h1>
        <p className={styles.lead}>{t.done.lead}</p>
      </section>
      <section className={styles.section} aria-labelledby="activate">
        <h2 id="activate" className={styles.sectionTitle}>
          {t.done.stepsTitle}
        </h2>
        <ol className={styles.steps}>
          {t.done.steps.map((step) => (
            <li key={step}>{format(step, lang)}</li>
          ))}
        </ol>
        <p className={styles.notice}>{t.done.noMail}</p>
        <div className={styles.actions}>
          <a className={styles.button} href={href(lang, 'recover')}>
            {t.done.recover}
          </a>
          <a className={`${styles.button} ${styles.primary}`} href={href(lang, 'download')}>
            {format(t.done.download, lang)}
          </a>
        </div>
      </section>
    </Shell>
  );
}
