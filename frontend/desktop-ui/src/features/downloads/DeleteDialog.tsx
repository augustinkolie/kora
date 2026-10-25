import { Button, Checkbox, Dialog, useToast } from '@app/design-system';
import type { Job } from '@app/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';

/**
 * Suppression d'un téléchargement ; le fichier n'est mis qu'à la corbeille (§7.6).
 * Monté pour un téléchargement donné (clé = identifiant) : la case repart décochée.
 */
export function DeleteDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [withFile, setWithFile] = useState(false);
  const [busy, setBusy] = useState(false);

  const confirm = () => {
    setBusy(true);
    invoke('downloads:delete', { jobId: job.id, deleteFile: withFile })
      .then(onClose)
      .catch((error: unknown) =>
        toast.show({
          title: t('downloads.actions.error'),
          message: error instanceof Error ? error.message : undefined,
          tone: 'danger',
        }),
      )
      .finally(() => setBusy(false));
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('downloads.deleteDialog.title')}
      description={t('downloads.deleteDialog.description', { name: job.title })}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button onClick={onClose}>{t('downloads.deleteDialog.cancel')}</Button>
          <Button variant="danger" disabled={busy} onClick={confirm}>
            {t('downloads.deleteDialog.confirm')}
          </Button>
        </>
      }
    >
      <Checkbox
        label={t('downloads.deleteDialog.withFile')}
        checked={withFile}
        onChange={(event) => setWithFile(event.target.checked)}
      />
    </Dialog>
  );
}
