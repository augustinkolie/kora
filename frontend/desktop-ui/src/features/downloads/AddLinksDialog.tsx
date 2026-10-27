import { Button, Dialog, Input, Select, Textarea, useToast } from '@app/design-system';
import { isValidFileName, segmentOptions } from '@app/shared/downloads-values';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import { useEntitlements } from '../../stores/license';
import { useSettings } from '../../stores/settings';
import { DirectoryField } from '../../app/transfers/DirectoryField';
import styles from '../../app/transfers/transfers.module.css';
import { fileNameFromUrl, parseLinks, suggestedDir } from '../../app/transfers/suggestedDir';

const MAX_LINKS = 500;

/** Ajout de liens (§7.1) : plusieurs liens, renommage d'un lien seul, dossier, segments. */
/** Monté à l'ouverture : chaque ouverture repart d'un formulaire vide. */
export function AddLinksDialog({
  onClose,
  initialText = '',
  referer,
}: {
  onClose: () => void;
  /** Lien reçu de l'extension navigateur. */
  initialText?: string;
  /** Referer du lien reçu de l'extension : appliqué seulement si ce lien est le seul ajouté. */
  referer?: string;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const settings = useSettings((state) => state.settings);
  const [text, setText] = useState(initialText);
  const [fileName, setFileName] = useState('');
  const maxSegments = useEntitlements().segments;
  const [segments, setSegments] = useState(Math.min(settings.segments, maxSegments));
  const [systemDefault, setSystemDefault] = useState('');
  const [chosenDir, setChosenDir] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    invoke('downloads:default-dir')
      .then(({ path }) => setSystemDefault(path))
      .catch(() => undefined);
  }, []);

  const { valid, invalid } = parseLinks(text);
  const single = valid.length === 1;
  const derivedName = single ? fileNameFromUrl(valid[0] ?? '') : undefined;
  const dir = chosenDir ?? suggestedDir(settings, systemDefault, fileName || derivedName);
  const renameError =
    fileName && !isValidFileName(fileName) ? t('downloads.addDialog.renameInvalid') : undefined;
  const linksError =
    valid.length > MAX_LINKS
      ? t('downloads.addDialog.tooMany')
      : invalid > 0
        ? t('downloads.addDialog.invalid', { count: invalid })
        : undefined;
  const canSubmit =
    valid.length > 0 && valid.length <= MAX_LINKS && !renameError && dir && !submitting;

  const submit = () => {
    if (!canSubmit) return;
    setSubmitting(true);
    invoke('downloads:add', {
      urls: valid,
      dir,
      segments,
      ...(single && fileName ? { fileName } : {}),
      ...(referer && single && valid[0] === parseLinks(initialText).valid[0] ? { referer } : {}),
    })
      .then(({ jobIds }) => {
        toast.show({
          title: t('downloads.addDialog.added', { count: jobIds.length }),
          tone: 'success',
        });
        onClose();
      })
      .catch((error: unknown) =>
        toast.show({
          title: t('downloads.addDialog.error'),
          message: error instanceof Error ? error.message : undefined,
          tone: 'danger',
        }),
      )
      .finally(() => setSubmitting(false));
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('downloads.addDialog.title')}
      description={t('downloads.addDialog.description')}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button onClick={onClose}>{t('downloads.addDialog.cancel')}</Button>
          <Button variant="primary" disabled={!canSubmit} onClick={submit}>
            {t('downloads.addDialog.submit')}
          </Button>
        </>
      }
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Textarea
          label={t('downloads.addDialog.links')}
          placeholder={t('downloads.addDialog.linksPlaceholder')}
          hint={
            valid.length > 0 ? t('downloads.addDialog.count', { count: valid.length }) : undefined
          }
          error={linksError}
          value={text}
          rows={5}
          autoFocus
          spellCheck={false}
          onChange={(event) => setText(event.target.value)}
        />
        {single ? (
          <Input
            label={t('downloads.addDialog.rename')}
            hint={t('downloads.addDialog.renameHint')}
            error={renameError}
            placeholder={derivedName}
            value={fileName}
            onChange={(event) => setFileName(event.target.value)}
          />
        ) : null}
        <DirectoryField value={dir} recent={settings.recentDirs} onChange={setChosenDir} />
        <Select
          label={t('downloads.addDialog.segments')}
          hint={t('downloads.addDialog.segmentsHint')}
          value={String(segments)}
          options={segmentOptions.map((value) => ({
            value: String(value),
            // Au-delà de l'offre Gratuit : visible mais réservé à PRO (§10.1).
            label: value > maxSegments ? t('license.proOnly', { value }) : String(value),
            disabled: value > maxSegments,
          }))}
          onChange={(event) => setSegments(Number(event.target.value))}
        />
      </form>
    </Dialog>
  );
}
