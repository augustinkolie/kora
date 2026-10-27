import { Badge, Button, ProgressBar, type BadgeTone } from '@app/design-system';
import type { Job, JobStatus } from '@app/shared';
import { brand } from '@app/shared/brand';
import { FileVideo, FolderOpen, Pause, Play, RotateCcw, X } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../api/bridge';
import { useApplyPreferences } from '../app/useApplyPreferences';
import { formatBytes, formatDuration, formatSpeed } from '../lib/format';
import { useJobsStore } from '../stores/jobs';
import styles from './ProgressWindow.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

const TONE: Record<JobStatus, BadgeTone> = {
  queued: 'neutral',
  running: 'accent',
  paused: 'warning',
  completed: 'success',
  failed: 'danger',
  canceled: 'neutral',
};

/**
 * Petite fenêtre de progression d'un téléchargement lancé depuis le navigateur : pourcentage,
 * octets reçus, vitesse, temps restant, pause / reprise / annulation, puis ouverture du fichier.
 * La fermer (bouton du système) n'arrête pas le téléchargement.
 */
export function ProgressWindow({ jobId }: { jobId: string }) {
  const { t, i18n } = useTranslation();
  useApplyPreferences();
  const job: Job | undefined = useJobsStore((store) => store.jobs[jobId]);
  const { pause, resume, cancel, retry } = useJobsStore.getState();

  useEffect(() => {
    document.title = job ? `${job.title} — ${brand.productName}` : brand.productName;
  }, [job]);

  if (!job) {
    return (
      <main className={styles.window}>
        <p className={styles.muted} role="status">
          {t('progressWindow.loading')}
        </p>
      </main>
    );
  }

  const progress = job.progress;
  const ratio = job.status === 'completed' ? 1 : (progress?.ratio ?? 0);
  const percent = new Intl.NumberFormat(i18n.language, { style: 'percent' }).format(
    Math.floor(ratio * 100) / 100,
  );
  const received =
    progress?.bytesDone !== undefined
      ? progress.bytesTotal
        ? t('progressWindow.received', {
            done: formatBytes(progress.bytesDone, i18n.language),
            total: formatBytes(progress.bytesTotal, i18n.language),
          })
        : formatBytes(progress.bytesDone, i18n.language)
      : '—';
  const running = job.status === 'running';
  const act = (action: (id: string) => Promise<void>) => () =>
    void action(job.id).catch(() => undefined);
  const open = (channel: 'jobs:open-file' | 'jobs:open-folder') => () =>
    void invoke(channel, { jobId: job.id }).catch(() => undefined);

  return (
    <main className={styles.window}>
      <header className={styles.header}>
        <FileVideo {...ICON} aria-hidden="true" />
        <h1 className={styles.title} title={job.title}>
          {job.title}
        </h1>
        <Badge tone={TONE[job.status]}>{t(`jobs.status.${job.status}`)}</Badge>
      </header>

      <ProgressBar
        label={t('progressWindow.progress')}
        value={ratio}
        valueText={percent}
        tone={job.status === 'failed' ? 'danger' : job.status === 'paused' ? 'paused' : 'accent'}
      />

      <dl className={styles.stats}>
        <div>
          <dt>{t('progressWindow.percent')}</dt>
          <dd className="tabular" data-stat="percent">
            {percent}
          </dd>
        </div>
        <div>
          <dt>{t('progressWindow.downloaded')}</dt>
          <dd className="tabular">{received}</dd>
        </div>
        <div>
          <dt>{t('progressWindow.speed')}</dt>
          <dd className="tabular">
            {running && progress?.speed !== undefined
              ? formatSpeed(progress.speed, i18n.language)
              : '—'}
          </dd>
        </div>
        <div>
          <dt>{t('progressWindow.remaining')}</dt>
          <dd className="tabular">
            {running && progress?.eta !== undefined ? formatDuration(progress.eta) : '—'}
          </dd>
        </div>
      </dl>

      {job.status === 'failed' && job.error ? (
        <p className={styles.error} role="alert">
          {job.error.message}
        </p>
      ) : null}

      <footer className={styles.actions}>
        {running || job.status === 'queued' ? (
          <Button icon={<Pause {...ICON} />} onClick={act(pause)}>
            {t('progressWindow.pause')}
          </Button>
        ) : null}
        {job.status === 'paused' ? (
          <Button variant="primary" icon={<Play {...ICON} />} onClick={act(resume)}>
            {t('progressWindow.resume')}
          </Button>
        ) : null}
        {job.status === 'failed' ? (
          <Button variant="primary" icon={<RotateCcw {...ICON} />} onClick={act(retry)}>
            {t('progressWindow.retry')}
          </Button>
        ) : null}
        {job.status === 'completed' ? (
          <>
            <Button variant="primary" onClick={open('jobs:open-file')}>
              {t('progressWindow.openFile')}
            </Button>
            <Button icon={<FolderOpen {...ICON} />} onClick={open('jobs:open-folder')}>
              {t('progressWindow.openFolder')}
            </Button>
          </>
        ) : null}
        {['queued', 'running', 'paused'].includes(job.status) ? (
          <Button variant="ghost" icon={<X {...ICON} />} onClick={act(cancel)}>
            {t('progressWindow.cancel')}
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => window.close()}>
            {t('progressWindow.close')}
          </Button>
        )}
      </footer>
      <p className={styles.muted}>{t('progressWindow.hint', { name: brand.productName })}</p>
    </main>
  );
}
