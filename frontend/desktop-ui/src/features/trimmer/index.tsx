import {
  Button,
  DropZone,
  EmptyState,
  PageHeader,
  ProgressBar,
  useToast,
} from '@app/design-system';
import type { Job, TrimmerMedia } from '@app/shared';
import { Scissors } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke, subscribe } from '../../api/bridge';
import { BinaryGate } from '../../app/binaries/BinaryGate';
import pageStyles from '../../app/page.module.css';
import { DeleteDialog } from '../../app/transfers/DeleteDialog';
import transferStyles from '../../app/transfers/transfers.module.css';
import { TransferView } from '../../app/transfers/TransferView';
import { useBinaries } from '../../stores/binaries';
import { useModuleJobs } from '../../stores/jobs';
import { Editor } from './Editor';
import styles from './trimmer.module.css';

/** Identifiant de la zone de dépôt (fichiers lus par le preload, événement `files:dropped`). */
const DROP_TARGET = 'trimmer';
const iconFor = () => Scissors;

/**
 * Module Découpage (§7.4) : un fichier déposé ou choisi est ouvert dans l'éditeur ; chaque
 * export est une tâche de la file, la liste sert d'historique.
 */
export default function TrimmerPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const jobs = useModuleJobs('trimmer');
  const ready = useBinaries((state) => {
    const status = state.states.ffmpeg?.status;
    return status === 'ready' || status === 'update-available';
  });
  const [media, setMedia] = useState<TrimmerMedia | null>(null);
  const [opening, setOpening] = useState(false);
  const [deleting, setDeleting] = useState<Job | null>(null);
  const onDelete = useCallback((job: Job) => setDeleting(job), []);

  const open = useCallback(
    (path: string | undefined) => {
      if (!path) return;
      setOpening(true);
      invoke('trimmer:open', { path })
        .then(setMedia)
        .catch((error: unknown) =>
          toast.show({
            title: t('trimmer.openError'),
            message: error instanceof Error ? error.message : undefined,
            tone: 'danger',
          }),
        )
        .finally(() => setOpening(false));
    },
    [t, toast],
  );

  useEffect(
    () =>
      subscribe('files:dropped', ({ target, paths }) => {
        if (target === DROP_TARGET) open(paths[0]);
      }),
    [open],
  );

  const browse = () => {
    invoke('files:pick-media', { multiple: false })
      .then(({ paths }) => open(paths[0]))
      .catch(() => toast.show({ title: t('trimmer.openError'), tone: 'danger' }));
  };

  return (
    <div className={transferStyles.page}>
      <PageHeader
        title={t('modules.trimmer.label')}
        description={t('modules.trimmer.description')}
        actions={<BinaryGate names={['ffmpeg']} />}
      />

      <div className={styles.top}>
        {media ? (
          <Editor key={media.url} media={media} onChange={() => setMedia(null)} />
        ) : (
          <DropZone
            label={t('trimmer.drop')}
            hint={t('trimmer.dropHint')}
            multiple={false}
            dropTarget={DROP_TARGET}
            disabled={!ready || opening}
            onBrowse={browse}
          />
        )}
        {opening ? (
          <div className={styles.loading}>
            <ProgressBar label={t('trimmer.opening')} />
            <span className={transferStyles.muted}>{t('trimmer.opening')}</span>
          </div>
        ) : null}
      </div>

      {jobs.length === 0 ? (
        media ? null : (
          <div className={pageStyles.content}>
            <EmptyState
              title={t('trimmer.emptyTitle')}
              description={t('trimmer.emptyDescription')}
              action={
                <Button disabled={!ready} onClick={browse}>
                  {t('trimmer.drop')}
                </Button>
              }
            />
          </div>
        )
      ) : (
        <div className={`${transferStyles.body} ${styles.history}`}>
          <TransferView
            label={t('modules.trimmer.label')}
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
