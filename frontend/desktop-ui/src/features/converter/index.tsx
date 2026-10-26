import {
  Button,
  DropZone,
  EmptyState,
  PageHeader,
  ProgressBar,
  useToast,
} from '@app/design-system';
import type { Job, MediaProbe } from '@app/shared';
import { formatPresets, type ConversionFormat } from '@app/shared/presets/index';
import { Music, RotateCcw, Video } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke, subscribe } from '../../api/bridge';
import { BinaryGate } from '../../app/binaries/BinaryGate';
import pageStyles from '../../app/page.module.css';
import { DeleteDialog } from '../../app/transfers/DeleteDialog';
import transferStyles from '../../app/transfers/transfers.module.css';
import { TransferView } from '../../app/transfers/TransferView';
import { useBinaries } from '../../stores/binaries';
import { useJobsStore, useModuleJobs } from '../../stores/jobs';
import { ConversionSetup } from './ConversionSetup';
import styles from './converter.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;
/** Identifiant de la zone de dépôt (fichiers lus par le preload, événement `files:dropped`). */
const DROP_TARGET = 'converter';

const iconFor = (job: Job) => {
  const format = (job.input as { format?: ConversionFormat } | undefined)?.format;
  return format && formatPresets[format]?.kind === 'audio' ? Music : Video;
};

/**
 * Module Conversion (§7.3) : fichiers déposés ou choisis, lus par `ffprobe`, convertis par
 * FFmpeg avec un préréglage ; la liste des tâches sert d'historique.
 */
export default function ConverterPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const jobs = useModuleJobs('converter');
  const retry = useJobsStore((state) => state.retry);
  const ready = useBinaries((state) => {
    const status = state.states.ffmpeg?.status;
    return status === 'ready' || status === 'update-available';
  });
  const [files, setFiles] = useState<MediaProbe[]>([]);
  const [reading, setReading] = useState(false);
  const [deleting, setDeleting] = useState<Job | null>(null);
  const [setupKey, setSetupKey] = useState(0);
  const onDelete = useCallback((job: Job) => setDeleting(job), []);
  const pending = useRef(0);

  const failed = useMemo(() => jobs.filter((job) => job.status === 'failed'), [jobs]);

  const read = useCallback(
    (paths: readonly string[]) => {
      if (paths.length === 0) return;
      pending.current += 1;
      setReading(true);
      invoke('converter:inspect', { paths: [...paths] })
        .then((probes) =>
          setFiles((current) => {
            const known = new Set(current.map((file) => file.path));
            return [...current, ...probes.filter((probe) => !known.has(probe.path))];
          }),
        )
        .catch((error: unknown) =>
          toast.show({
            title: t('converter.readError'),
            message: error instanceof Error ? error.message : undefined,
            tone: 'danger',
          }),
        )
        .finally(() => {
          pending.current -= 1;
          if (pending.current === 0) setReading(false);
        });
    },
    [t, toast],
  );

  useEffect(
    () =>
      subscribe('files:dropped', ({ target, paths }) => {
        if (target === DROP_TARGET) read(paths);
      }),
    [read],
  );

  const browse = () => {
    invoke('files:pick-media', { multiple: true })
      .then(({ paths }) => read(paths))
      .catch(() => toast.show({ title: t('converter.readError'), tone: 'danger' }));
  };

  const clear = () => {
    setFiles([]);
    setSetupKey((key) => key + 1);
  };

  return (
    <div className={transferStyles.page}>
      <PageHeader
        title={t('modules.converter.label')}
        description={t('modules.converter.description')}
        actions={<BinaryGate names={['ffmpeg']} />}
      />

      <div className={styles.top}>
        <DropZone
          label={t('converter.drop')}
          hint={t('converter.dropHint')}
          dropTarget={DROP_TARGET}
          disabled={!ready}
          onBrowse={browse}
        />
        {reading ? (
          <div className={styles.reading}>
            <ProgressBar label={t('converter.reading')} />
            <span className={transferStyles.muted}>{t('converter.reading')}</span>
          </div>
        ) : null}
        {files.length > 0 ? (
          <ConversionSetup
            key={setupKey}
            files={files}
            onRemove={(path) => setFiles((current) => current.filter((file) => file.path !== path))}
            onClear={clear}
          />
        ) : null}
      </div>

      {jobs.length === 0 ? (
        files.length === 0 ? (
          <div className={pageStyles.content}>
            <EmptyState
              title={t('converter.emptyTitle')}
              description={t('converter.emptyDescription')}
              action={
                <Button disabled={!ready} onClick={browse}>
                  {t('converter.drop')}
                </Button>
              }
            />
          </div>
        ) : null
      ) : (
        <div className={transferStyles.body}>
          {failed.length > 0 ? (
            <div className={styles.toolbar}>
              <Button
                size="sm"
                icon={<RotateCcw {...ICON} />}
                onClick={() => {
                  for (const job of failed) void retry(job.id).catch(() => undefined);
                }}
              >
                {t('converter.retryFailed', { count: failed.length })}
              </Button>
            </div>
          ) : null}
          <TransferView
            label={t('modules.converter.label')}
            jobs={jobs}
            iconFor={iconFor}
            onDelete={onDelete}
            copyLink={false}
            stop="cancel"
          />
        </div>
      )}

      {deleting ? (
        <DeleteDialog key={deleting.id} job={deleting} onClose={() => setDeleting(null)} />
      ) : null}
    </div>
  );
}
