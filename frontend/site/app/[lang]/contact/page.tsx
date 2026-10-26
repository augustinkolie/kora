import { Shell } from '../../../components/Shell';
import { brand } from '@app/shared/brand';
import styles from '../../../components/site.module.css';
import { dictionary, href } from '../../../lib/i18n';
import { pageMetadata } from '../../../lib/metadata';
import { pageLang, type PageProps } from '../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'contact');
}

export default async function Contact({ params }: PageProps) {
  const lang = await pageLang(params);
  const t = dictionary(lang);
  return (
    <Shell lang={lang} page="contact">
      <section className={styles.section}>
        <h1 className={styles.pageTitle}>{t.contact.title}</h1>
        <p className={styles.lead}>{t.contact.lead}</p>
      </section>
      <section className={`${styles.section} ${styles.split}`}>
        <div className={styles.card}>
          <h2 className={styles.sectionTitle}>{t.contact.emailLabel}</h2>
          <p>
            <a href={`mailto:${brand.contactEmail}`}>{brand.contactEmail}</a>
          </p>
          <p>{t.contact.delay}</p>
        </div>
        <div className={styles.card}>
          <h2 className={styles.sectionTitle}>{t.contact.licenseTitle}</h2>
          <p>{t.contact.licenseText}</p>
          <p>
            {t.contact.lostKey} <a href={href(lang, 'recover')}>{t.footer.recover}</a>
          </p>
        </div>
      </section>
    </Shell>
  );
}
