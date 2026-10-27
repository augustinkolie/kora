import { Button, Checkbox, Dialog, RadioGroup, Select, Tabs, useToast } from '@app/design-system';
import type { AudioFormat, MediaAnalysis, MediaChoice } from '@app/shared';
import { audioFormats, heightLabel, playlistHeights } from '@app/shared/media-values';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import { DirectoryField } from '../../app/transfers/DirectoryField';
import { suggestedDir } from '../../app/transfers/suggestedDir';
import transferStyles from '../../app/transfers/transfers.module.css';
import { formatDuration } from '../../lib/format';
import { useSettings } from '../../stores/settings';
import styles from './media.module.css';
import type { MediaTab } from './VideoDialog';
import { useErrorToast } from '../../app/useErrorToast';

type Playlist = Extract<MediaAnalysis, { kind: 'playlist' }>;

/**
 * Playlist (§7.2) : éléments à cocher (tous par défaut), qualité maximale ou audio seul pour
 * l'ensemble, puis une tâche par élément coché. Monté à l'ouverture.
 */
export function PlaylistDialog({
  analysis,
  initialTab,
  systemDefault,
  onClose,
}: {
  analysis: Playlist;
  initialTab: MediaTab;
  systemDefault: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const showError = useErrorToast();
  const settings = useSettings((state) => state.settings);
  const [tab, setTab] = useState<MediaTab>(initialTab);
  const [height, setHeight] = useState('720');
  const [audioFormat, setAudioFormat] = useState<AudioFormat>('mp3');
  const [selected, setSelected] = useState(() => new Set(analysis.entries.map((_, i) => i)));
  const [chosenDir, setChosenDir] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const count = selected.size;
  const allSelected = count === analysis.entries.length;
  const dir =
    chosenDir ??
    suggestedDir(settings, systemDefault, { category: tab === 'audio' ? 'audio' : 'video' });
  const choice: MediaChoice =
    tab === 'audio'
      ? { kind: 'audio', format: audioFormat }
      : { kind: 'video', height: height === 'best' ? null : Number(height) };

  const toggle = (index: number) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const submit = () => {
    if (count === 0 || !dir || submitting) return;
    setSubmitting(true);
    invoke('media:add', {
      items: analysis.entries
        .filter((_, index) => selected.has(index))
        .map(({ url, title }) => ({
          url,
          title,
          ...(analysis.referer ? { referer: analysis.referer } : {}),
        })),
      dir,
      choice,
    })
      .then(({ jobIds }) => {
        toast.show({
          title: t('media.playlist.added', { count: jobIds.length }),
          tone: 'success',
        });
        onClose();
      })
      .catch((error: unknown) => showError(t('media.choice.error'), error))
      .finally(() => setSubmitting(false));
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={analysis.title}
      description={t('media.playlist.description', { count: analysis.entries.length })}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button onClick={onClose}>{t('media.cancel')}</Button>
          <Button variant="primary" disabled={count === 0 || !dir || submitting} onClick={submit}>
            {t('media.playlist.submit', { count })}
          </Button>
        </>
      }
    >
      <div className={transferStyles.form}>
        <Tabs
          label={t('media.choice.tabs')}
          value={tab}
          onValueChange={setTab}
          items={[
            { id: 'video', label: t('media.choice.video') },
            { id: 'audio', label: t('media.choice.audio') },
          ]}
        >
          <div className={styles.tabPanel}>
            {tab === 'video' ? (
              <Select
                label={t('media.playlist.quality')}
                hint={t('media.playlist.qualityHint')}
                value={height}
                options={[
                  { value: 'best', label: t('media.choice.best') },
                  ...playlistHeights.map((value) => ({
                    value: String(value),
                    label: t('media.playlist.upTo', { label: heightLabel(value) }),
                  })),
                ]}
                onChange={(event) => setHeight(event.target.value)}
              />
            ) : (
              <RadioGroup
                label={t('media.choice.format')}
                hideLabel
                value={audioFormat}
                onValueChange={setAudioFormat}
                options={audioFormats.map((format) => ({
                  value: format,
                  label: t(`media.choice.${format}`),
                }))}
              />
            )}
          </div>
        </Tabs>

        <fieldset className={transferStyles.files}>
          <legend className={transferStyles.filesLegend}>{t('media.playlist.items')}</legend>
          <Checkbox
            label={t('media.playlist.selectAll')}
            checked={allSelected}
            onChange={() =>
              setSelected(allSelected ? new Set() : new Set(analysis.entries.map((_, i) => i)))
            }
          />
          <ul className={transferStyles.fileList}>
            {analysis.entries.map((entry, index) => (
              <li key={`${index}-${entry.url}`}>
                <Checkbox
                  label={entry.title}
                  description={entry.duration ? formatDuration(entry.duration) : undefined}
                  checked={selected.has(index)}
                  onChange={() => toggle(index)}
                />
              </li>
            ))}
          </ul>
          <p
            className={count === 0 ? transferStyles.errorText : transferStyles.muted}
            role="status"
          >
            {count === 0
              ? t('media.playlist.noneSelected')
              : t('media.playlist.selected', { count })}
          </p>
          {analysis.truncated ? (
            <p className={transferStyles.muted}>{t('media.playlist.truncated')}</p>
          ) : null}
        </fieldset>
        <DirectoryField value={dir} recent={settings.recentDirs} onChange={setChosenDir} />
      </div>
    </Dialog>
  );
}
