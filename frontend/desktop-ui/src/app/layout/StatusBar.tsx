import { Badge, Tooltip } from '@app/design-system';
import { ArrowDown, Moon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatBytes, formatSpeed } from '../../lib/format';
import styles from './StatusBar.module.css';

/**
 * TODO(phase-7) : valeurs d'exemple, clairement marquées « Aperçu » dans l'interface.
 * À remplacer par les événements `network:state` et `datasaver:usage` (docs/PROGRESS.md, Phase 7).
 */
const PREVIEW = {
  network: 'online',
  speedBytesPerSecond: 1.2 * 1024 * 1024,
  activeJobs: 3,
  dataTodayBytes: 640 * 1024 * 1024,
  dataBudgetBytes: 2 * 1024 * 1024 * 1024,
  offPeak: { start: '00:00', end: '06:00' },
} as const;

const ICON = { size: 14, strokeWidth: 1.75 } as const;

/** Barre d'état permanente (28 px) : réseau, vitesse, tâches, data (§9.4). */
export function StatusBar() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const data = PREVIEW;

  return (
    <footer className={styles.statusBar} aria-label={t('status.label')}>
      <span className={styles.item}>
        <span className={`${styles.dot} ${styles[data.network]}`} aria-hidden="true" />
        {t(`status.${data.network}`)}
      </span>
      <span className={`${styles.item} tabular`}>
        <ArrowDown {...ICON} aria-hidden="true" />
        {formatSpeed(data.speedBytesPerSecond, locale)}
      </span>
      <span className={styles.item}>{t('status.active', { count: data.activeJobs })}</span>
      <span className={`${styles.item} numeric`}>
        {t('status.dataToday', {
          used: formatBytes(data.dataTodayBytes, locale),
          budget: formatBytes(data.dataBudgetBytes, locale),
        })}
      </span>
      <span className={styles.item}>
        <Moon {...ICON} aria-hidden="true" />
        {t('status.offPeak', data.offPeak)}
      </span>
      <span className={styles.preview}>
        <Tooltip content={t('status.previewHint')} placement="top">
          <button
            type="button"
            className={styles.previewButton}
            aria-label={t('status.previewHint')}
          >
            <Badge tone="warning">{t('status.preview')}</Badge>
          </button>
        </Tooltip>
      </span>
    </footer>
  );
}
