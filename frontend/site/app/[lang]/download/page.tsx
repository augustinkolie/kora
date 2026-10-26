import { Island } from '../../../components/Island';
import { Shell } from '../../../components/Shell';
import styles from '../../../components/site.module.css';
import { dictionary, format } from '../../../lib/i18n';
import type { DownloadData } from '../../../lib/islands';
import { pageMetadata } from '../../../lib/metadata';
import { pageLang, type PageProps } from '../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'download');
}

/**
 * Télécharger (§11) : versions et tailles lues à l'ouverture de la page (`GET /releases/latest`),
 * fichier conseillé selon le système détecté (`islands/download.ts`).
 */
export default async function DownloadPage({ params }: PageProps) {
  const lang = await pageLang(params);
  const t = dictionary(lang);
  const d = t.download;
  const data: DownloadData = {
    lang,
    texts: {
      recommended: d.recommended,
      detected: d.detected,
      button: d.button,
      version: d.version,
      others: d.others,
      file: d.file,
      fileSize: d.fileSize,
      checksum: d.checksum,
      none: d.none,
      unavailable: d.unavailable,
      mac: format(d.mac, lang),
      mobile: format(d.mobile, lang),
      megabytes: d.megabytes,
      ia32Note: d.ia32Note,
      systems: d.systems,
    },
    classes: {
      section: styles.section ?? '',
      sectionTitle: styles.sectionTitle ?? '',
      notice: styles.notice ?? '',
      release: styles.release ?? '',
      muted: styles.muted ?? '',
      button: styles.button ?? '',
      primary: styles.primary ?? '',
      mono: styles.mono ?? '',
      tableWrap: styles.tableWrap ?? '',
      table: styles.table ?? '',
    },
  };
  return (
    <Shell lang={lang} page="download">
      <section className={styles.section}>
        <h1 className={styles.pageTitle}>{format(d.title, lang)}</h1>
        <p className={styles.lead}>{d.lead}</p>
      </section>
      <section className={styles.section} id="releases" aria-live="polite">
        {/* Place de la carte du fichier conseillé réservée : rien ne bouge à l'arrivée des versions. */}
        <div className={`${styles.release} ${styles.pending}`}>
          <p className={styles.muted} role="status">
            {d.loading}
          </p>
        </div>
        <noscript>
          <p className={styles.notice}>{t.common.noscript}</p>
        </noscript>
      </section>
      <section className={styles.section} aria-labelledby="steps">
        <h2 id="steps" className={styles.sectionTitle}>
          {d.stepsTitle}
        </h2>
        <ol className={styles.steps}>
          {d.steps.map((step) => (
            <li key={step}>{format(step, lang)}</li>
          ))}
        </ol>
      </section>
      <Island name="download" data={data} />
    </Shell>
  );
}
