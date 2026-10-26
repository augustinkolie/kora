import { Shell } from '../../../components/Shell';
import { entitlements } from '@app/shared/entitlements';
import styles from '../../../components/site.module.css';
import { dictionary, format, href } from '../../../lib/i18n';
import { pageMetadata } from '../../../lib/metadata';
import { pageLang, type PageProps } from '../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'pricing');
}

export default async function Pricing({ params }: PageProps) {
  const lang = await pageLang(params);
  const t = dictionary(lang);
  const { free, pro } = entitlements;
  const amount = (value: number | null) => (value === null ? t.common.unlimited : String(value));
  const soon = (label: string) => `${label} (${t.common.soon.toLowerCase()})`;
  const rows: [string, string, string][] = [
    [t.pricing.rows.downloads, amount(free.concurrentDownloads), amount(pro.concurrentDownloads)],
    [t.pricing.rows.segments, amount(free.segments), amount(pro.segments)],
    [
      t.pricing.rows.conversions,
      free.monthlyConversions === null
        ? t.common.unlimited
        : format(t.pricing.rows.conversionsFree, lang, { count: free.monthlyConversions }),
      amount(pro.monthlyConversions),
    ],
    [t.pricing.rows.playlists, amount(free.playlistItems), amount(pro.playlistItems)],
    [
      soon(t.pricing.rows.transcription),
      t.pricing.rows.transcriptionFree,
      t.pricing.rows.transcriptionPro,
    ],
    [t.pricing.rows.datasaver, t.common.included, t.common.included],
    [soon(t.pricing.rows.share), t.common.included, t.common.included],
  ];
  return (
    <Shell lang={lang} page="pricing">
      <section className={styles.section}>
        <h1 className={styles.pageTitle}>{t.pricing.title}</h1>
        <p className={styles.lead}>{t.pricing.lead}</p>
      </section>

      <section className={styles.section}>
        <div className={styles.plans}>
          <article className={styles.plan}>
            <h2 className={styles.sectionTitle}>{t.pricing.freeName}</h2>
            <p className={styles.price}>{t.pricing.freePrice}</p>
            <p className={styles.muted}>{t.pricing.freeText}</p>
            <div>
              <a className={styles.button} href={href(lang, 'download')}>
                {t.pricing.freeCta}
              </a>
            </div>
          </article>
          <article className={`${styles.plan} ${styles.planPro}`}>
            <h2 className={styles.sectionTitle}>{t.pricing.proName}</h2>
            <p>
              <span className={styles.price}>{format(t.pricing.proPrice, lang)}</span>{' '}
              <span className={styles.muted}>{t.pricing.proPeriod}</span>
            </p>
            <p className={styles.muted}>{t.pricing.proText}</p>
            <div>
              <a className={`${styles.button} ${styles.primary}`} href={href(lang, 'checkout')}>
                {t.pricing.proCta}
              </a>
            </div>
          </article>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t.pricing.feature}</th>
                <th scope="col">{t.common.free}</th>
                <th scope="col">{t.common.pro}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, freeValue, proValue]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{freeValue}</td>
                  <td>{proValue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.muted}>{t.pricing.note}</p>
      </section>

      <section className={styles.section} aria-labelledby="faq">
        <h2 id="faq" className={styles.sectionTitle}>
          {t.pricing.faqTitle}
        </h2>
        <div className={styles.faq}>
          {t.pricing.faq.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p className={styles.answer}>{format(item.a, lang)}</p>
            </details>
          ))}
        </div>
      </section>
    </Shell>
  );
}
