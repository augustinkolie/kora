import { Button, Checkbox, Dialog, Input, ProgressBar, Tabs, useToast } from '@app/design-system';
import type { TorrentInspection } from '@app/shared';
import { FileUp, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import { formatBytes } from '../../lib/format';
import { useSettings } from '../../stores/settings';
import { DirectoryField } from '../../app/transfers/DirectoryField';
import styles from '../../app/transfers/transfers.module.css';
import { suggestedDir } from '../../app/transfers/suggestedDir';

const ICON = { size: 16, strokeWidth: 1.75 } as const;
const MAGNET = /^magnet:\?.*xt=urn:btih:[a-z0-9]{32,40}/i;

type Source = 'file' | 'magnet';

/** Torrent ou magnet (§7.1) : lecture du contenu, choix des fichiers, puis démarrage. */
/** Monté à l'ouverture : chaque ouverture repart de zéro. */
export function TorrentDialog({
  onClose,
  initialMagnet,
}: {
  onClose: () => void;
  /** Magnet reçu de l'extension navigateur. */
  initialMagnet?: string;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const settings = useSettings((state) => state.settings);
  const [source, setSource] = useState<Source>(initialMagnet ? 'magnet' : 'file');
  const [magnet, setMagnet] = useState(initialMagnet ?? '');
  const [analyzing, setAnalyzing] = useState(false);
  const [inspection, setInspection] = useState<TorrentInspection | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [systemDefault, setSystemDefault] = useState('');
  const [chosenDir, setChosenDir] = useState<string | null>(null);

  useEffect(() => {
    invoke('downloads:default-dir')
      .then(({ path }) => setSystemDefault(path))
      .catch(() => undefined);
  }, []);

  const close = () => {
    if (analyzing && MAGNET.test(magnet))
      void invoke('downloads:cancel-inspection', { uri: magnet }).catch(() => undefined);
    setAnalyzing(false);
    onClose();
  };

  const show = (result: TorrentInspection | null) => {
    if (!result) return;
    setInspection(result);
    setSelected(new Set(result.files.map((file) => file.index)));
  };

  const fail = (error: unknown) =>
    toast.show({
      title: t('downloads.torrent.error'),
      message: error instanceof Error ? error.message : undefined,
      tone: 'danger',
    });

  const pickFile = () => {
    invoke('downloads:pick-torrent').then(show).catch(fail);
  };

  const analyze = () => {
    setAnalyzing(true);
    invoke('downloads:inspect-magnet', { uri: magnet.trim() })
      .then(show)
      .catch(fail)
      .finally(() => setAnalyzing(false));
  };

  const toggle = (index: number) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const firstName = inspection?.files.find((file) => selected.has(file.index))?.path;
  const dir = chosenDir ?? suggestedDir(settings, systemDefault, firstName);
  const selectedSize =
    inspection?.files
      .filter((file) => selected.has(file.index))
      .reduce((sum, file) => sum + file.size, 0) ?? 0;
  const allSelected = inspection !== null && selected.size === inspection.files.length;

  const submit = () => {
    if (!inspection || selected.size === 0 || !dir) return;
    invoke('downloads:add-torrent', {
      inspectionId: inspection.inspectionId,
      dir,
      selectFiles: [...selected],
    })
      .then(() => {
        toast.show({ title: t('downloads.torrent.added'), tone: 'success' });
        onClose();
      })
      .catch(fail);
  };

  return (
    <Dialog
      open
      onClose={close}
      title={inspection ? inspection.name : t('downloads.torrent.title')}
      description={
        inspection
          ? formatBytes(inspection.totalSize, i18n.language)
          : t('downloads.torrent.description')
      }
      closeLabel={t('common.close')}
      footer={
        inspection ? (
          <>
            <Button onClick={close}>{t('downloads.addDialog.cancel')}</Button>
            <Button variant="primary" disabled={selected.size === 0} onClick={submit}>
              {t('downloads.torrent.submit')}
            </Button>
          </>
        ) : undefined
      }
    >
      {inspection ? (
        <div className={styles.form}>
          <fieldset className={styles.files}>
            <legend className={styles.filesLegend}>{t('downloads.torrent.files')}</legend>
            <Checkbox
              label={t('downloads.torrent.selectAll')}
              checked={allSelected}
              onChange={() =>
                setSelected(
                  allSelected ? new Set() : new Set(inspection.files.map((file) => file.index)),
                )
              }
            />
            <ul className={styles.fileList}>
              {inspection.files.map((file) => (
                <li key={file.index}>
                  <Checkbox
                    label={file.path}
                    description={formatBytes(file.size, i18n.language)}
                    checked={selected.has(file.index)}
                    onChange={() => toggle(file.index)}
                  />
                </li>
              ))}
            </ul>
            <p className={selected.size === 0 ? styles.errorText : styles.muted} role="status">
              {selected.size === 0
                ? t('downloads.torrent.noneSelected')
                : t('downloads.torrent.selected', {
                    count: selected.size,
                    size: formatBytes(selectedSize, i18n.language),
                  })}
            </p>
          </fieldset>
          <DirectoryField value={dir} recent={settings.recentDirs} onChange={setChosenDir} />
        </div>
      ) : (
        <Tabs
          label={t('downloads.torrent.tabs')}
          value={source}
          onValueChange={setSource}
          items={[
            { id: 'file', label: t('downloads.torrent.fileTab') },
            { id: 'magnet', label: t('downloads.torrent.magnetTab') },
          ]}
        >
          {source === 'file' ? (
            <Button variant="primary" icon={<FileUp {...ICON} />} onClick={pickFile}>
              {t('downloads.torrent.pickFile')}
            </Button>
          ) : (
            <form
              className={styles.form}
              onSubmit={(event) => {
                event.preventDefault();
                if (MAGNET.test(magnet.trim()) && !analyzing) analyze();
              }}
            >
              <Input
                label={t('downloads.torrent.magnet')}
                placeholder={t('downloads.torrent.magnetPlaceholder')}
                value={magnet}
                spellCheck={false}
                error={
                  magnet.trim() && !MAGNET.test(magnet.trim())
                    ? t('downloads.torrent.magnetInvalid')
                    : undefined
                }
                onChange={(event) => setMagnet(event.target.value)}
              />
              {analyzing ? (
                <div className={styles.analyzing}>
                  <ProgressBar label={t('downloads.torrent.analyzing')} />
                  <span className={styles.muted}>{t('downloads.torrent.analyzing')}</span>
                </div>
              ) : (
                <Button
                  type="submit"
                  variant="primary"
                  icon={<Search {...ICON} />}
                  disabled={!MAGNET.test(magnet.trim())}
                >
                  {t('downloads.torrent.analyze')}
                </Button>
              )}
            </form>
          )}
        </Tabs>
      )}
    </Dialog>
  );
}
