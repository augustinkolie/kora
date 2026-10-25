import {
  Badge,
  IconButton,
  ProgressBar,
  useToast,
  VirtualTable,
  type BadgeTone,
  type VirtualTableColumn,
} from '@app/design-system';
import type { DownloadCategory, Job } from '@app/shared';
import { categoryOf } from '@app/shared/downloads-values';
import {
  AppWindow,
  Archive,
  Copy,
  File,
  FileText,
  FolderOpen,
  Music,
  Pause,
  Play,
  RotateCcw,
  SquareArrowOutUpRight,
  Trash2,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import { formatBytes, formatDuration, formatSpeed } from '../../lib/format';
import { useJobsStore } from '../../stores/jobs';
import styles from './downloads.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

const CATEGORY_ICON: Record<DownloadCategory, LucideIcon> = {
  video: Video,
  audio: Music,
  document: FileText,
  archive: Archive,
  program: AppWindow,
  other: File,
};

const STATUS_TONE: Record<Job['status'], BadgeTone> = {
  queued: 'neutral',
  running: 'info',
  paused: 'warning',
  completed: 'success',
  failed: 'danger',
  canceled: 'neutral',
};

function Actions({ job, onDelete }: { job: Job; onDelete: (job: Job) => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const pause = useJobsStore((state) => state.pause);
  const resume = useJobsStore((state) => state.resume);
  const retry = useJobsStore((state) => state.retry);
  const name = job.title;
  const run = (action: () => Promise<unknown>, success?: string) => () => {
    action()
      .then(() => success && toast.show({ title: success, tone: 'success', duration: 2000 }))
      .catch((error: unknown) =>
        toast.show({
          title: t('downloads.actions.error'),
          message: error instanceof Error ? error.message : undefined,
          tone: 'danger',
        }),
      );
  };

  // Action principale selon l'état, puis dossier, lien et suppression.
  const primary =
    job.status === 'running' || job.status === 'queued' ? (
      <IconButton
        size="sm"
        label={t('downloads.actions.pause', { name })}
        icon={<Pause {...ICON} />}
        onClick={run(() => pause(job.id))}
      />
    ) : job.status === 'paused' ? (
      <IconButton
        size="sm"
        label={t('downloads.actions.resume', { name })}
        icon={<Play {...ICON} />}
        onClick={run(() => resume(job.id))}
      />
    ) : job.status === 'completed' ? (
      <IconButton
        size="sm"
        label={t('downloads.actions.open', { name })}
        icon={<SquareArrowOutUpRight {...ICON} />}
        onClick={run(() => invoke('downloads:open-file', { jobId: job.id }))}
      />
    ) : (
      <IconButton
        size="sm"
        label={t('downloads.actions.retry', { name })}
        icon={<RotateCcw {...ICON} />}
        onClick={run(() => retry(job.id))}
      />
    );

  return (
    <div className={styles.actions}>
      {primary}
      <IconButton
        size="sm"
        label={t('downloads.actions.folder', { name })}
        icon={<FolderOpen {...ICON} />}
        onClick={run(() => invoke('downloads:open-folder', { jobId: job.id }))}
      />
      <IconButton
        size="sm"
        label={t('downloads.actions.copy', { name })}
        icon={<Copy {...ICON} />}
        onClick={run(
          () => invoke('downloads:copy-link', { jobId: job.id }),
          t('downloads.actions.copied'),
        )}
      />
      <IconButton
        size="sm"
        label={t('downloads.actions.delete', { name })}
        icon={<Trash2 {...ICON} />}
        onClick={() => onDelete(job)}
      />
    </div>
  );
}

/** Liste virtualisée des téléchargements (§7.1, §14 : 1 000 lignes fluides). */
export function DownloadList({
  jobs,
  onDelete,
}: {
  jobs: readonly Job[];
  onDelete: (job: Job) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const columns = useMemo<VirtualTableColumn<Job>[]>(
    () => [
      {
        key: 'name',
        header: t('downloads.columns.name'),
        width: 'minmax(200px, 1fr)',
        render: (job) => {
          const Icon = CATEGORY_ICON[categoryOf(job.title)];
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
        header: t('downloads.columns.size'),
        width: '88px',
        align: 'end',
        numeric: true,
        render: (job) =>
          job.progress?.bytesTotal
            ? formatBytes(job.progress.bytesTotal, locale)
            : t('downloads.unknownSize'),
      },
      {
        key: 'progress',
        header: t('downloads.columns.progress'),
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
        header: t('downloads.columns.speed'),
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
        header: t('downloads.columns.eta'),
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
        header: t('downloads.columns.status'),
        width: '112px',
        render: (job) => (
          <span data-job-status={job.status}>
            <Badge tone={STATUS_TONE[job.status]} dot={job.status === 'running'}>
              {t(`jobs.status.${job.status}`)}
            </Badge>
          </span>
        ),
      },
      {
        key: 'actions',
        header: t('downloads.columns.actions'),
        width: '136px',
        align: 'end',
        render: (job) => <Actions job={job} onDelete={onDelete} />,
      },
    ],
    [t, locale, onDelete],
  );

  return (
    <div className={styles.listHost}>
      <VirtualTable
        label={t('modules.downloads.label')}
        columns={columns}
        rows={jobs}
        getRowKey={(job) => job.id}
        rowHeight={56}
        emptyLabel={t('jobs.empty')}
      />
    </div>
  );
}
