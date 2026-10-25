import { Badge, Button, IconButton, ProgressBar, Tooltip } from '@app/design-system';
import type { BinaryName, BinaryState } from '@app/shared';
import { binaryInfo } from '@app/shared/binaries-values';
import { Download, RefreshCw, RotateCcw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatBytes, formatDuration, formatSpeed } from '../../lib/format';
import styles from './BinaryGate.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

export interface BinaryCardProps {
  name: BinaryName;
  state: BinaryState;
  /** Demande d'installation : l'appelant affiche la confirmation (§5.3). */
  onInstall: () => void;
  onCancel: () => void;
}

/** État d'un binaire externe et action associée, affiché dans l'en-tête d'une page de module. */
export function BinaryCard({ name, state, onInstall, onCancel }: BinaryCardProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const display = binaryInfo[name].displayName;

  switch (state.status) {
    case 'ready':
      return (
        <div className={styles.card} data-binary={name} data-status={state.status}>
          <Tooltip content={t('binaries.readyHint', { version: state.version })} placement="bottom">
            <span className={styles.focusable} tabIndex={0}>
              <Badge tone="success" dot>
                {t('binaries.ready', { name: display })}
              </Badge>
            </span>
          </Tooltip>
        </div>
      );

    case 'absent':
      return (
        <div className={styles.card} data-binary={name} data-status={state.status}>
          <Badge tone="warning" dot>
            {t('binaries.absent', { name: display })}
          </Badge>
          <Button size="sm" variant="primary" icon={<Download {...ICON} />} onClick={onInstall}>
            {t('binaries.install', { size: formatBytes(state.size, locale) })}
          </Button>
        </div>
      );

    case 'update-available':
      return (
        <div className={styles.card} data-binary={name} data-status={state.status}>
          <Tooltip
            content={t('binaries.updateHint', {
              version: state.version,
              latestVersion: state.latestVersion,
            })}
            placement="bottom"
          >
            <span className={styles.focusable} tabIndex={0}>
              <Badge tone="info" dot>
                {t('binaries.updateAvailable', { name: display })}
              </Badge>
            </span>
          </Tooltip>
          <Button size="sm" icon={<RefreshCw {...ICON} />} onClick={onInstall}>
            {t('binaries.update', { size: formatBytes(state.size, locale) })}
          </Button>
        </div>
      );

    case 'downloading': {
      const ratio = state.bytesTotal > 0 ? state.bytesDone / state.bytesTotal : 0;
      const percent = Math.floor(ratio * 100);
      const speed = formatSpeed(state.speed, locale);
      const connecting = state.bytesDone === 0 && state.speed === 0;
      const text = connecting
        ? t('binaries.connecting')
        : state.eta !== undefined && state.speed > 0
          ? t('binaries.progressEta', { percent, speed, eta: formatDuration(state.eta) })
          : t('binaries.progress', { percent, speed });
      return (
        <div
          className={`${styles.card} ${styles.progressCard}`}
          data-binary={name}
          data-status={state.status}
        >
          <div className={styles.progressBody}>
            <span className={styles.progressLabel}>
              {t('binaries.downloading', { name: display })}
            </span>
            <ProgressBar
              label={t('binaries.downloading', { name: display })}
              value={ratio}
              valueText={text}
            />
            <span className={`${styles.progressText} numeric`}>{text}</span>
          </div>
          <IconButton
            size="sm"
            label={t('binaries.cancel', { name: display })}
            icon={<X {...ICON} />}
            onClick={onCancel}
          />
        </div>
      );
    }

    case 'installing':
      return (
        <div
          className={`${styles.card} ${styles.progressCard}`}
          data-binary={name}
          data-status={state.status}
        >
          <div className={styles.progressBody}>
            <span className={styles.progressLabel}>
              {t('binaries.installing', { name: display })}
            </span>
            <ProgressBar label={t('binaries.installing', { name: display })} />
          </div>
        </div>
      );

    case 'error':
      return (
        <div
          className={`${styles.card} ${styles.errorCard}`}
          data-binary={name}
          data-status={state.status}
        >
          <div className={styles.errorBody}>
            <Badge tone="danger" dot>
              {t('binaries.error', { name: display })}
            </Badge>
            <p className={styles.errorText} role="alert">
              {t(`binaries.errors.${state.code}`)}
            </p>
          </div>
          {state.code !== 'missing' ? (
            <Button size="sm" icon={<RotateCcw {...ICON} />} onClick={onInstall}>
              {t('binaries.retry')}
            </Button>
          ) : null}
        </div>
      );

    case 'unsupported':
      return (
        <div className={styles.card} data-binary={name} data-status={state.status}>
          <Badge>{t('binaries.unsupported', { name: display })}</Badge>
        </div>
      );
  }
}
