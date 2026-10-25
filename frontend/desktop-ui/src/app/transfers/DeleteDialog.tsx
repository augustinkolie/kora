import { Button, Checkbox, Dialog, useToast } from '@app/design-system';
import type { Job } from '@app/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';

/**
 * Suppression d'une tâche (téléchargement, média) ; le fichier n'est mis qu'à la corbeille
 * (§7.6). Monté pour une tâche donnée (clé = identifiant) : la case repart décochée.
 */
export function DeleteDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [withFile, setWithFile] = useState(false);
  const [busy, setBusy] = useState(false);

  const confirm = () => {
    setBusy(true);
    invoke('jobs:delete', { jobId: job.id, deleteFile: withFile })
      .then(onClose)
      .catch((error: unknown) =>
        toast.show({
          title: t('transfers.actions.error'),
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
      title={t('transfers.deleteDialog.title')}
      description={t('transfers.deleteDialog.description', { name: job.title })}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button onClick={onClose}>{t('transfers.deleteDialog.cancel')}</Button>
          <Button variant="danger" disabled={busy} onClick={confirm}>
            {t('transfers.deleteDialog.confirm')}
          </Button>
        </>
      }
    >
      <Checkbox
        label={t('transfers.deleteDialog.withFile')}
        checked={withFile}
        onChange={(event) => setWithFile(event.target.checked)}
      />
    </Dialog>
  );
}
