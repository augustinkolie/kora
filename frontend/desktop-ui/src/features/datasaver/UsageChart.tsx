import { useTranslation } from 'react-i18next';
import { formatBytes } from '../../lib/format';
import styles from './datasaver.module.css';

/** « 2026-10-26 » → « 26/10 » (fr) ou « 10/26 » (en). */
function shortDay(day: string, locale: string): string {
  const [, month = '', date = ''] = day.split('-');
  return locale.startsWith('en') ? `${month}/${date}` : `${date}/${month}`;
}

/**
 * Consommation des 30 derniers jours (§7.8) : barres pleines (couleur unie, aucun dégradé), le
 * jour courant mis en avant ; les mêmes valeurs dans un tableau pour les lecteurs d'écran.
 */
export function UsageChart({ history }: { history: readonly { day: string; bytes: number }[] }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const max = Math.max(1, ...history.map((entry) => entry.bytes));
  const total = history.reduce((sum, entry) => sum + entry.bytes, 0);

  if (total === 0) {
    return (
      <figure className={styles.chart}>
        <p className={styles.chartEmpty}>{t('datasaver.history.empty')}</p>
      </figure>
    );
  }

  return (
    <figure className={styles.chart}>
      <figcaption className={styles.chartCaption}>
        {t('datasaver.history.caption', { total: formatBytes(total, locale) })}
      </figcaption>
      <div className={styles.chartBody} aria-hidden="true">
        <span className={`${styles.chartMax} tabular`}>{formatBytes(max, locale)}</span>
        <div className={styles.bars}>
          {history.map((entry, index) => (
            <div
              key={entry.day}
              className={styles.barSlot}
              title={`${shortDay(entry.day, locale)} : ${formatBytes(entry.bytes, locale)}`}
            >
              <div
                className={index === history.length - 1 ? styles.barToday : styles.bar}
                style={{
                  height: `${entry.bytes > 0 ? Math.max(2, (entry.bytes / max) * 100) : 0}%`,
                }}
              />
            </div>
          ))}
        </div>
        <div className={styles.axis}>
          {history.map((entry, index) => (
            <span key={entry.day} className="tabular">
              {index % 5 === 4 || index === history.length - 1 ? shortDay(entry.day, locale) : ''}
            </span>
          ))}
        </div>
      </div>
      <table className={styles.srOnly}>
        <caption>{t('datasaver.history.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('datasaver.history.day')}</th>
            <th scope="col">{t('datasaver.history.data')}</th>
          </tr>
        </thead>
        <tbody>
          {history.map((entry) => (
            <tr key={entry.day}>
              <td>{shortDay(entry.day, locale)}</td>
              <td>{formatBytes(entry.bytes, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
