import { networkModules } from '@app/shared/datasaver-values';
import { ArrowDown, Moon, PauseCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatBytes, formatSpeed } from '../../lib/format';
import { useDataSaver } from '../../stores/datasaver';
import { useJobsStore } from '../../stores/jobs';
import { useSettings } from '../../stores/settings';
import styles from './StatusBar.module.css';

const ICON = { size: 14, strokeWidth: 1.75 } as const;
const NETWORK = new Set<string>(networkModules);

/**
 * Barre d'état permanente (28 px, §9.4) : réseau, vitesse, tâches actives, data du jour / budget,
 * heures creuses, suspension en cours. Valeurs réelles, sans aucune interrogation périodique :
 * tout arrive par les événements des tâches et de l'économie de données.
 */
export function StatusBar() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const state = useDataSaver((store) => store.state);
  const settings = useSettings((store) => store.settings);
  // Un seul nombre par sélection : la barre ne se redessine que si la valeur affichée change.
  const speed = useJobsStore((store) =>
    Object.values(store.jobs).reduce(
      (sum, job) =>
        job.status === 'running' && NETWORK.has(job.module)
          ? sum + (job.progress?.speed ?? 0)
          : sum,
      0,
    ),
  );
  const active = useJobsStore(
    (store) => Object.values(store.jobs).filter((job) => job.status === 'running').length,
  );
  const network = state?.network ?? 'online';
  const today = state?.todayBytes ?? 0;
  const budget = state?.budget;

  return (
    <footer className={styles.statusBar} aria-label={t('status.label')}>
      <span className={styles.item} data-network={network}>
        <span className={`${styles.dot} ${styles[network]}`} aria-hidden="true" />
        {t(`status.${network}`)}
      </span>
      <span className={`${styles.item} tabular`}>
        <ArrowDown {...ICON} aria-hidden="true" />
        {formatSpeed(speed, locale)}
      </span>
      <span className={styles.item}>{t('status.active', { count: active })}</span>
      <span className={`${styles.item} numeric`} data-status="data">
        {budget && budget.period !== 'none'
          ? t(budget.period === 'day' ? 'status.dataToday' : 'status.dataMonth', {
              used: formatBytes(budget.used, locale),
              budget: formatBytes(budget.bytes, locale),
            })
          : t('status.dataTodayOnly', { used: formatBytes(today, locale) })}
      </span>
      {settings.offPeakEnabled ? (
        <span className={styles.item} data-active={state?.offPeakActive ? 'true' : undefined}>
          <Moon {...ICON} aria-hidden="true" />
          {t(state?.offPeakActive ? 'status.offPeakNow' : 'status.offPeak', {
            start: settings.offPeakStart,
            end: settings.offPeakEnd,
          })}
        </span>
      ) : null}
      {state?.hold ? (
        <span className={`${styles.item} ${styles.hold}`} role="status">
          <PauseCircle {...ICON} aria-hidden="true" />
          {t(state.hold === 'budget' ? 'status.holdBudget' : 'status.holdOffline')}
        </span>
      ) : null}
    </footer>
  );
}
