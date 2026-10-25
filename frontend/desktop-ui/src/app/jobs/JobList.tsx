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
import { Pause, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useJobsStore } from '../../stores/jobs';
import styles from './JobList.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

const STATUS_TONE: Record<Job['status'], BadgeTone> = {
  queued: 'neutral',
  running: 'info',
  paused: 'warning',
  completed: 'success',
  failed: 'danger',
  canceled: 'neutral',
};

const PROGRESS_TONE = {
  completed: 'success',
  failed: 'danger',
  paused: 'paused',
  canceled: 'paused',
} as const;

function JobActions({ job }: { job: Job }) {
  const { t } = useTranslation();
  const toast = useToast();
  const pause = useJobsStore((state) => state.pause);
  const resume = useJobsStore((state) => state.resume);
  const cancel = useJobsStore((state) => state.cancel);
  const retry = useJobsStore((state) => state.retry);
  const remove = useJobsStore((state) => state.remove);
  const run = (action: (id: string) => Promise<void>) => () => {
    action(job.id).catch(() => toast.show({ title: t('jobs.actionError'), tone: 'danger' }));
  };
  const label = (key: 'pause' | 'resume' | 'cancel' | 'retry' | 'remove') =>
    t(`jobs.${key}`, { title: job.title });

  return (
    <div className={styles.actions}>
      {job.status === 'running' || job.status === 'queued' ? (
        <IconButton
          size="sm"
          label={label('pause')}
          icon={<Pause {...ICON} />}
          onClick={run(pause)}
        />
      ) : null}
      {job.status === 'paused' ? (
        <IconButton
          size="sm"
          label={label('resume')}
          icon={<Play {...ICON} />}
          onClick={run(resume)}
        />
      ) : null}
      {job.status === 'failed' || job.status === 'canceled' ? (
        <IconButton
          size="sm"
          label={label('retry')}
          icon={<RotateCcw {...ICON} />}
          onClick={run(retry)}
        />
      ) : null}
      {job.status === 'running' || job.status === 'queued' || job.status === 'paused' ? (
        <IconButton
          size="sm"
          label={label('cancel')}
          icon={<X {...ICON} />}
          onClick={run(cancel)}
        />
      ) : (
        <IconButton
          size="sm"
          label={label('remove')}
          icon={<Trash2 {...ICON} />}
          onClick={run(remove)}
        />
      )}
    </div>
  );
}

/**
 * Liste virtualisée des tâches d'un module (§6, §14) : état, progression, pause, reprise,
 * annulation, relance et retrait. Réutilisée par chaque module à partir de la Phase 3.
 */
export function JobList({ jobs }: { jobs: readonly Job[] }) {
  const { t } = useTranslation();

  const columns = useMemo<VirtualTableColumn<Job>[]>(
    () => [
      {
        key: 'title',
        header: t('jobs.columns.title'),
        width: 'minmax(180px, 1fr)',
        render: (job) => (
          <span className={styles.title}>
            <span className={styles.name}>{job.title}</span>
            {job.error ? (
              <span className={styles.error}>{job.error.message}</span>
            ) : job.priority !== 'normal' ? (
              <span className={styles.priority}>{t(`jobs.priority.${job.priority}`)}</span>
            ) : null}
          </span>
        ),
      },
      {
        key: 'status',
        header: t('jobs.columns.status'),
        width: '120px',
        render: (job) => (
          <span data-job-status={job.status}>
            <Badge tone={STATUS_TONE[job.status]} dot={job.status === 'running'}>
              {t(`jobs.status.${job.status}`)}
            </Badge>
          </span>
        ),
      },
      {
        key: 'progress',
        header: t('jobs.columns.progress'),
        width: 'minmax(160px, 240px)',
        render: (job) => {
          const ratio = job.progress?.ratio ?? 0;
          const tone =
            job.status in PROGRESS_TONE
              ? PROGRESS_TONE[job.status as keyof typeof PROGRESS_TONE]
              : 'accent';
          return (
            <span className={styles.progress}>
              <ProgressBar label={job.title} value={ratio} tone={tone} />
              <span className={`${styles.percent} tabular`}>{Math.floor(ratio * 100)} %</span>
            </span>
          );
        },
      },
      {
        key: 'actions',
        header: t('jobs.columns.actions'),
        width: '96px',
        align: 'end',
        render: (job) => <JobActions job={job} />,
      },
    ],
    [t],
  );

  return (
    <div className={styles.host}>
      <VirtualTable
        label={t('jobs.label')}
        columns={columns}
        rows={jobs}
        getRowKey={(job) => job.id}
        rowHeight={52}
        emptyLabel={t('jobs.empty')}
      />
    </div>
  );
}
