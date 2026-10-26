import {
  Badge,
  IconButton,
  ProgressBar,
  useToast,
  VirtualTable,
  type BadgeTone,
  type VirtualTableColumn,
} from '@app/design-system';
import type { Job } from '@app/shared';
import {
  Copy,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  SquareArrowOutUpRight,
  Moon,
  Trash2,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import { formatBytes, formatDuration, formatSpeed } from '../../lib/format';
import { useJobsStore } from '../../stores/jobs';
import styles from './transfers.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

const STATUS_TONE: Record<Job['status'], BadgeTone> = {
  queued: 'neutral',
  running: 'info',
  paused: 'warning',
  completed: 'success',
  failed: 'danger',
  canceled: 'neutral',
};

function Actions({
  job,
  copyLink,
  stop,
  later,
  onDelete,
}: {
  job: Job;
  copyLink: boolean;
  stop: 'pause' | 'cancel';
  later: boolean;
  onDelete: (job: Job) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const pause = useJobsStore((state) => state.pause);
  const resume = useJobsStore((state) => state.resume);
  const retry = useJobsStore((state) => state.retry);
  const cancel = useJobsStore((state) => state.cancel);
  const name = job.title;
  const run = (action: () => Promise<unknown>, success?: string) => () => {
    action()
      .then(() => success && toast.show({ title: success, tone: 'success', duration: 2000 }))
      .catch((error: unknown) =>
        toast.show({
          title: t('transfers.actions.error'),
          message: error instanceof Error ? error.message : undefined,
          tone: 'danger',
        }),
      );
  };

  // Action principale selon l'état, puis dossier, lien et suppression.
  const primary =
    stop === 'cancel' && (job.status === 'running' || job.status === 'queued') ? (
      <IconButton
        size="sm"
        label={t('transfers.actions.cancel', { name })}
        icon={<X {...ICON} />}
        onClick={run(() => cancel(job.id))}
      />
    ) : job.status === 'running' || job.status === 'queued' ? (
      <IconButton
        size="sm"
        label={t('transfers.actions.pause', { name })}
        icon={<Pause {...ICON} />}
        onClick={run(() => pause(job.id))}
      />
    ) : job.status === 'paused' ? (
      <IconButton
        size="sm"
        label={t('transfers.actions.resume', { name })}
        icon={<Play {...ICON} />}
        onClick={run(() => resume(job.id))}
      />
    ) : job.status === 'completed' ? (
      <IconButton
        size="sm"
        label={t('transfers.actions.open', { name })}
        icon={<SquareArrowOutUpRight {...ICON} />}
        onClick={run(() => invoke('jobs:open-file', { jobId: job.id }))}
      />
    ) : (
      <IconButton
        size="sm"
        label={t('transfers.actions.retry', { name })}
        icon={<RotateCcw {...ICON} />}
        onClick={run(() => retry(job.id))}
      />
    );

  const finished =
    job.status === 'completed' || job.status === 'failed' || job.status === 'canceled';
  return (
    <div className={styles.actions}>
      {primary}
      {later && !finished ? (
        <IconButton
          size="sm"
          label={t(job.later ? 'transfers.actions.now' : 'transfers.actions.later', { name })}
          icon={job.later ? <Zap {...ICON} /> : <Moon {...ICON} />}
          onClick={run(() => invoke('jobs:set-later', { jobId: job.id, later: !job.later }))}
        />
      ) : null}
      <IconButton
        size="sm"
        label={t('transfers.actions.folder', { name })}
        icon={<FolderOpen {...ICON} />}
        onClick={run(() => invoke('jobs:open-folder', { jobId: job.id }))}
      />
      {copyLink ? (
        <IconButton
          size="sm"
          label={t('transfers.actions.copy', { name })}
          icon={<Copy {...ICON} />}
          onClick={run(
            () => invoke('jobs:copy-link', { jobId: job.id }),
            t('transfers.actions.copied'),
          )}
        />
      ) : null}
      <IconButton
        size="sm"
        label={t('transfers.actions.delete', { name })}
        icon={<Trash2 {...ICON} />}
        onClick={() => onDelete(job)}
      />
    </div>
  );
}

export interface TransferListProps {
  /** Nom accessible du tableau. */
  label: string;
  jobs: readonly Job[];
  /** Icône de la ligne (catégorie du fichier, vidéo ou audio…). */
  iconFor: (job: Job) => LucideIcon;
  onDelete: (job: Job) => void;
  /** Action « Copier le lien » (tâches issues d'un lien) ; absente pour les fichiers locaux. */
  copyLink?: boolean;
  /**
   * Action sur une tâche en cours : pause (reprise là où elle s'est arrêtée) ou annulation
   * (travail qui ne reprend pas en cours de route, comme une conversion).
   */
  stop?: 'pause' | 'cancel';
  /** Action « Plus tard » / « Maintenant » (tâches réseau, heures creuses §7.8). */
  later?: boolean;
}

/**
 * Liste virtualisée des tâches qui produisent un fichier — téléchargements (§7.1), médias
 * (§7.2) — avec leurs actions (§14 : 1 000 lignes fluides).
 */
export function TransferList({
  label,
  jobs,
  iconFor,
  onDelete,
  copyLink = true,
  stop = 'pause',
  later = false,
}: TransferListProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const columns = useMemo<VirtualTableColumn<Job>[]>(
    () => [
      {
        key: 'name',
        header: t('transfers.columns.name'),
        width: 'minmax(200px, 1fr)',
        render: (job) => {
          const Icon = iconFor(job);
          return (
            <span className={styles.name} data-download={job.title}>
              <Icon {...ICON} aria-hidden="true" className={styles.categoryIcon} />
              <span className={styles.nameText}>
                <span className={styles.title} title={job.title}>
                  {job.title}
                </span>
                {job.error ? (
                  <span className={styles.errorText} title={job.error.message}>
                    {job.error.message}
                  </span>
                ) : null}
              </span>
            </span>
          );
        },
      },
      {
        key: 'size',
        header: t('transfers.columns.size'),
        width: '88px',
        align: 'end',
        numeric: true,
        render: (job) =>
          job.progress?.bytesTotal
            ? formatBytes(job.progress.bytesTotal, locale)
            : t('transfers.unknownSize'),
      },
      {
        key: 'progress',
        header: t('transfers.columns.progress'),
        width: 'minmax(120px, 180px)',
        render: (job) => {
          const ratio = job.progress?.ratio ?? 0;
          const tone =
            job.status === 'completed'
              ? 'success'
              : job.status === 'failed'
                ? 'danger'
                : job.status === 'running'
                  ? 'accent'
                  : 'paused';
          return (
            <span className={styles.progress}>
              <ProgressBar label={job.title} value={ratio} tone={tone} />
              <span className={`${styles.percent} tabular`}>{Math.floor(ratio * 100)} %</span>
            </span>
          );
        },
      },
      {
        key: 'speed',
        header: t('transfers.columns.speed'),
        width: '96px',
        align: 'end',
        numeric: true,
        render: (job) =>
          job.status === 'running' && job.progress?.speed
            ? formatSpeed(job.progress.speed, locale)
            : '',
      },
      {
        key: 'eta',
        header: t('transfers.columns.eta'),
        width: '96px',
        align: 'end',
        numeric: true,
        render: (job) =>
          job.status === 'running' && job.progress?.eta !== undefined
            ? formatDuration(job.progress.eta)
            : '',
      },
      {
        key: 'status',
        header: t('transfers.columns.status'),
        width: '112px',
        render: (job) => (
          <span data-job-status={job.status}>
            <Badge tone={STATUS_TONE[job.status]} dot={job.status === 'running'}>
              {job.later && job.status === 'queued'
                ? t('transfers.laterStatus')
                : t(`jobs.status.${job.status}`)}
            </Badge>
          </span>
        ),
      },
      {
        key: 'actions',
        header: t('transfers.columns.actions'),
        // Une action de plus (« Plus tard ») pour les tâches réseau.
        width: later ? '168px' : '136px',
        align: 'end',
        render: (job) => (
          <Actions job={job} copyLink={copyLink} stop={stop} later={later} onDelete={onDelete} />
        ),
      },
    ],
    [t, locale, iconFor, onDelete, copyLink, stop, later],
  );

  return (
    <div className={styles.listHost}>
      <VirtualTable
        label={label}
        columns={columns}
        rows={jobs}
        getRowKey={(job) => job.id}
        rowHeight={56}
        emptyLabel={t('jobs.empty')}
      />
    </div>
  );
}
