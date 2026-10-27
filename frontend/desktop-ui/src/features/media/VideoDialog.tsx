import { Button, Dialog, RadioGroup, Tabs, useToast } from '@app/design-system';
import type { AudioFormat, MediaAnalysis, MediaChoice } from '@app/shared';
import { heightLabel } from '@app/shared/media-values';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import { DirectoryField } from '../../app/transfers/DirectoryField';
import { suggestedDir } from '../../app/transfers/suggestedDir';
import transferStyles from '../../app/transfers/transfers.module.css';
import { formatBytes, formatDuration } from '../../lib/format';
import { useSettings } from '../../stores/settings';
import styles from './media.module.css';
import { useErrorToast } from '../../app/useErrorToast';

type Video = Extract<MediaAnalysis, { kind: 'video' }>;
export type MediaTab = 'video' | 'audio';

/** Qualité proposée par défaut : 720p (bon compromis sur data mobile), sinon la plus proche en dessous. */
const DEFAULT_HEIGHT = 720;

const keyOf = (height: number | null) => (height === null ? 'best' : String(height));

function defaultVideoKey(options: Video['video']): string | null {
  const below = options.find((option) => option.height !== null && option.height <= DEFAULT_HEIGHT);
  const option = below ?? options.at(-1);
  return option ? keyOf(option.height) : null;
}

/**
 * Choix de la qualité d'une vidéo (§7.2) : onglets Vidéo / Audio, taille affichée pour chaque
 * qualité, dossier de destination. Monté à l'ouverture.
 */
export function VideoDialog({
  analysis,
  initialTab,
  systemDefault,
  onClose,
}: {
  analysis: Video;
  initialTab: MediaTab;
  systemDefault: string;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const showError = useErrorToast();
  const settings = useSettings((state) => state.settings);
  const hasVideo = analysis.video.length > 0;
  const [tab, setTab] = useState<MediaTab>(hasVideo ? initialTab : 'audio');
  const [videoKey, setVideoKey] = useState(defaultVideoKey(analysis.video));
  const [audioFormat, setAudioFormat] = useState<AudioFormat>('mp3');
  const [chosenDir, setChosenDir] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const dir =
    chosenDir ??
    suggestedDir(settings, systemDefault, { category: tab === 'audio' ? 'audio' : 'video' });
  const size = (bytes: number | null) =>
    bytes === null
      ? t('media.choice.unknownSize')
      : t('media.choice.approx', { size: formatBytes(bytes, i18n.language) });

  const choice: MediaChoice | null =
    tab === 'audio'
      ? analysis.audio.length > 0
        ? { kind: 'audio', format: audioFormat }
        : null
      : videoKey === null
        ? null
        : { kind: 'video', height: videoKey === 'best' ? null : Number(videoKey) };

  const submit = () => {
    if (!choice || !dir || submitting) return;
    setSubmitting(true);
    invoke('media:add', {
      items: [
        {
          url: analysis.url,
          title: analysis.title,
          ...(analysis.referer ? { referer: analysis.referer } : {}),
        },
      ],
      dir,
      choice,
    })
      .then(() => {
        toast.show({ title: t('media.choice.added'), tone: 'success' });
        onClose();
      })
      .catch((error: unknown) => showError(t('media.choice.error'), error))
      .finally(() => setSubmitting(false));
  };

  const meta = [analysis.site, analysis.duration ? formatDuration(analysis.duration) : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Dialog
      open
      onClose={onClose}
      title={analysis.title}
      description={meta}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button onClick={onClose}>{t('media.cancel')}</Button>
          <Button variant="primary" disabled={!choice || !dir || submitting} onClick={submit}>
            {t('media.choice.submit')}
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
              hasVideo ? (
                <RadioGroup
                  label={t('media.choice.quality')}
                  hideLabel
                  value={videoKey}
                  onValueChange={setVideoKey}
                  options={analysis.video.map((option) => ({
                    value: keyOf(option.height),
                    label:
                      option.height === null
                        ? t('media.choice.best')
                        : `${heightLabel(option.height)}${option.fps && option.fps > 30 ? ` ${Math.round(option.fps)} i/s` : ''}`,
                    detail: `${option.ext.toUpperCase()} · ${size(option.size)}`,
                  }))}
                />
              ) : (
                <p className={transferStyles.muted}>{t('media.choice.noVideo')}</p>
              )
            ) : analysis.audio.length > 0 ? (
              <RadioGroup
                label={t('media.choice.format')}
                hideLabel
                value={audioFormat}
                onValueChange={setAudioFormat}
                options={analysis.audio.map((option) => ({
                  value: option.format,
                  label: t(`media.choice.${option.format}`),
                  detail: size(option.size),
                }))}
              />
            ) : (
              <p className={transferStyles.muted}>{t('media.choice.noAudio')}</p>
            )}
          </div>
        </Tabs>
        <DirectoryField value={dir} recent={settings.recentDirs} onChange={setChosenDir} />
      </div>
    </Dialog>
  );
}
