import { Button, Checkbox, IconButton, RadioGroup, Tabs, useToast } from '@app/design-system';
import type { ConversionFormat, ConversionQuality, MediaProbe } from '@app/shared';
import {
  audioConversionFormats,
  conversionQualities,
  estimateSize,
  formatPresets,
  videoConversionFormats,
  type FormatKind,
} from '@app/shared/presets/index';
import { FileAudio, FileVideo, FileWarning, Music, Repeat, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import { DirectoryField } from '../../app/transfers/DirectoryField';
import { suggestedDir } from '../../app/transfers/suggestedDir';
import transferStyles from '../../app/transfers/transfers.module.css';
import { formatBytes, formatDuration } from '../../lib/format';
import { useSettings } from '../../stores/settings';
import styles from './converter.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

/** Un fichier peut-il produire ce type de fichier ? (vidéo → vidéo ou audio ; audio → audio) */
function convertible(file: MediaProbe, kind: FormatKind): boolean {
  if (file.error) return false;
  return kind === 'video' ? file.video !== null : file.audio !== null;
}

function details(file: MediaProbe, locale: string, unknown: string): string {
  return [
    file.duration ? formatDuration(file.duration) : unknown,
    file.video ? `${file.video.width}×${file.video.height}` : null,
    [file.video?.codec, file.audio?.codec].filter(Boolean).join(' / ').toUpperCase() || null,
    formatBytes(file.size, locale),
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Préparation d'un lot (§7.3) : fichiers lus par `ffprobe`, format et qualité (taille estimée
 * avant de convertir), destination. Une tâche par fichier compatible.
 */
export function ConversionSetup({
  files,
  onRemove,
  onClear,
}: {
  files: readonly MediaProbe[];
  onRemove: (path: string) => void;
  onClear: () => void;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const settings = useSettings((state) => state.settings);
  const hasVideo = files.some((file) => convertible(file, 'video'));
  const [kind, setKind] = useState<FormatKind>(hasVideo ? 'video' : 'audio');
  const [videoFormat, setVideoFormat] = useState<ConversionFormat>('mp4');
  const [audioFormat, setAudioFormat] = useState<ConversionFormat>('mp3');
  const [quality, setQuality] = useState<ConversionQuality>('medium');
  const [nextToSource, setNextToSource] = useState(true);
  const [systemDefault, setSystemDefault] = useState('');
  const [chosenDir, setChosenDir] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    invoke('downloads:default-dir')
      .then(({ path }) => setSystemDefault(path))
      .catch(() => undefined);
  }, []);

  const format = kind === 'video' ? videoFormat : audioFormat;
  const lossless = formatPresets[format].lossless;
  const targets = files.filter((file) => convertible(file, kind));
  const skipped = files.length - targets.length;
  const dir = chosenDir ?? suggestedDir(settings, systemDefault, { category: kind });

  const estimate = (target: ConversionFormat, level: ConversionQuality) => {
    const sizes = targets.map((file) =>
      estimateSize(
        {
          duration: file.duration,
          height: file.video?.height ?? null,
          hasAudio: file.audio !== null,
          channels: file.audio?.channels ?? null,
          sampleRate: file.audio?.sampleRate ?? null,
        },
        target,
        level,
      ),
    );
    if (sizes.length === 0 || sizes.some((size) => size === null)) {
      return t('converter.estimateUnknown');
    }
    const total = sizes.reduce<number>((sum, size) => sum + (size ?? 0), 0);
    return t('converter.estimate', { size: formatBytes(total, i18n.language) });
  };

  const submit = (target: ConversionFormat, items: readonly MediaProbe[]) => {
    if (items.length === 0 || submitting || (!nextToSource && !dir)) return;
    setSubmitting(true);
    invoke('converter:add', {
      paths: items.map((file) => file.path),
      format: target,
      quality,
      dir: nextToSource ? null : dir,
    })
      .then(({ jobIds }) => {
        toast.show({ title: t('converter.added', { count: jobIds.length }), tone: 'success' });
        onClear();
      })
      .catch((error: unknown) =>
        toast.show({
          title: t('converter.addError'),
          message: error instanceof Error ? error.message : undefined,
          tone: 'danger',
        }),
      )
      .finally(() => setSubmitting(false));
  };

  const videos = files.filter((file) => convertible(file, 'video'));

  return (
    <section className={styles.setup} aria-labelledby="converter-files">
      <div className={styles.setupHeader}>
        <h2 id="converter-files" className={styles.setupTitle}>
          {t('converter.files', { count: files.length })}
        </h2>
        <Button size="sm" variant="ghost" onClick={onClear}>
          {t('converter.clear')}
        </Button>
      </div>
      <ul className={styles.files}>
        {files.map((file) => {
          const Icon = file.error ? FileWarning : file.video ? FileVideo : FileAudio;
          return (
            <li key={file.path} className={styles.file} data-file={file.name}>
              <Icon {...ICON} aria-hidden="true" className={styles.fileIcon} />
              <span className={styles.fileText}>
                <span className={styles.fileName} title={file.path}>
                  {file.name}
                </span>
                <span className={file.error ? transferStyles.errorText : transferStyles.muted}>
                  {file.error ?? details(file, i18n.language, t('converter.noDuration'))}
                </span>
              </span>
              <IconButton
                size="sm"
                label={t('converter.remove', { name: file.name })}
                icon={<X {...ICON} />}
                onClick={() => onRemove(file.path)}
              />
            </li>
          );
        })}
      </ul>

      <div className={styles.options}>
        <Tabs
          label={t('converter.tabs')}
          value={kind}
          onValueChange={setKind}
          items={[
            { id: 'video', label: t('converter.video') },
            { id: 'audio', label: t('converter.audio') },
          ]}
        >
          <div className={styles.choices}>
            <RadioGroup
              label={t('converter.format')}
              value={format}
              onValueChange={kind === 'video' ? setVideoFormat : setAudioFormat}
              options={(kind === 'video' ? videoConversionFormats : audioConversionFormats).map(
                (value) => ({ value, label: t(`converter.formats.${value}`) }),
              )}
            />
            {lossless ? (
              <div>
                <p className={transferStyles.muted}>{t('converter.lossless')}</p>
                <p className={transferStyles.muted}>{estimate(format, quality)}</p>
              </div>
            ) : (
              <RadioGroup
                label={t('converter.quality')}
                value={quality}
                onValueChange={setQuality}
                options={conversionQualities.map((value) => ({
                  value,
                  label: t(
                    kind === 'video'
                      ? `converter.qualities.${value}`
                      : `converter.audioQualities.${value}`,
                  ),
                  detail: estimate(format, value),
                }))}
              />
            )}
          </div>
        </Tabs>

        <Checkbox
          label={t('converter.nextToSource')}
          checked={nextToSource}
          onChange={(event) => setNextToSource(event.target.checked)}
        />
        {nextToSource ? null : (
          <DirectoryField value={dir} recent={settings.recentDirs} onChange={setChosenDir} />
        )}
        {skipped > 0 ? (
          <p className={transferStyles.muted} role="status">
            {t('converter.skipped', { count: skipped })}
          </p>
        ) : null}

        <div className={styles.actions}>
          <Button
            variant="primary"
            icon={<Repeat {...ICON} />}
            disabled={targets.length === 0 || submitting}
            onClick={() => submit(format, targets)}
          >
            {t('converter.submit', { count: targets.length })}
          </Button>
          {videos.length > 0 && kind === 'video' ? (
            <Button
              icon={<Music {...ICON} />}
              disabled={submitting}
              onClick={() => submit('mp3', videos)}
            >
              {t('converter.extractAudio')}
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
