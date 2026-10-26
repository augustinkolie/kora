import { Button, Checkbox, Input, ProgressBar, RadioGroup, useToast } from '@app/design-system';
import type { TrimMode, TrimmerMedia } from '@app/shared';
import { formatTimecode, parseTimecode } from '@app/shared/timecode';
import { Pause, Play, Scissors, SkipBack, SkipForward } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import { DirectoryField } from '../../app/transfers/DirectoryField';
import { suggestedDir } from '../../app/transfers/suggestedDir';
import transferStyles from '../../app/transfers/transfers.module.css';
import { formatBytes, formatDuration } from '../../lib/format';
import { useSettings } from '../../stores/settings';
import { Timeline } from './Timeline';
import styles from './trimmer.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;
const round = (value: number) => Math.round(value * 100) / 100;

/** Un champ début / fin : saisie libre au centième, validée à la sortie du champ ou sur Entrée. */
function TimeField({
  label,
  value,
  error,
  onCommit,
}: {
  label: string;
  value: number;
  error?: string | undefined;
  onCommit: (seconds: number | undefined) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(formatTimecode(value));
  const [editing, setEditing] = useState(false);
  const shown = editing ? text : formatTimecode(value);
  const invalid = editing && text.trim() !== '' && parseTimecode(text) === undefined;
  return (
    <Input
      label={label}
      hint={t('trimmer.timeHint')}
      error={invalid ? t('trimmer.invalidTime') : error}
      value={shown}
      inputMode="decimal"
      spellCheck={false}
      className="tabular"
      onFocus={() => {
        setText(formatTimecode(value));
        setEditing(true);
      }}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        setEditing(false);
        onCommit(parseTimecode(text));
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
      }}
    />
  );
}

/** Éléments où les raccourcis I / O / Espace ne s'appliquent pas (saisie, boutons natifs). */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName)
  );
}

/**
 * Éditeur du module Découpage (§7.4) : lecteur, timeline, début / fin au centième, raccourcis
 * I / O / Espace, export rapide ou précis.
 */
export function Editor({ media, onChange }: { media: TrimmerMedia; onChange: () => void }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const settings = useSettings((state) => state.settings);
  const { probe } = media;
  const duration = probe.duration ?? 0;
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(round(duration));
  const [playing, setPlaying] = useState(false);
  const [playable, setPlayable] = useState(true);
  const [thumbnails, setThumbnails] = useState<{ time: number; url: string }[]>([]);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [loading, setLoading] = useState({ thumbnails: probe.video !== null, waveform: true });
  const [waveformError, setWaveformError] = useState(false);
  const [mode, setMode] = useState<TrimMode>('fast');
  const [nextToSource, setNextToSource] = useState(true);
  const [systemDefault, setSystemDefault] = useState('');
  const [chosenDir, setChosenDir] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const stopAt = useRef<number | null>(null);

  useEffect(() => {
    invoke('downloads:default-dir')
      .then(({ path }) => setSystemDefault(path))
      .catch(() => undefined);
    if (probe.video) {
      invoke('trimmer:thumbnails', { path: probe.path })
        .then(({ thumbnails: list }) => setThumbnails(list))
        .catch(() => undefined)
        .finally(() => setLoading((current) => ({ ...current, thumbnails: false })));
    }
    invoke('trimmer:waveform', { path: probe.path })
      .then(({ peaks: list }) => setPeaks(list))
      .catch(() => setWaveformError(true))
      .finally(() => setLoading((current) => ({ ...current, waveform: false })));
  }, [probe.path, probe.video]);

  const currentTime = () => round(mediaRef.current?.currentTime ?? 0);
  const togglePlay = () => {
    const element = mediaRef.current;
    if (!element || !playable) return;
    if (element.paused) {
      stopAt.current = null;
      void element.play().catch(() => setPlayable(false));
    } else element.pause();
  };
  const setRange = (nextStart: number, nextEnd: number) => {
    setStart(round(Math.max(0, nextStart)));
    setEnd(round(Math.min(duration, nextEnd)));
  };
  const markStart = () => setRange(Math.min(currentTime(), end - 0.1), end);
  const markEnd = () => setRange(start, Math.max(currentTime(), start + 0.1));
  const playClip = () => {
    const element = mediaRef.current;
    if (!element || !playable) return;
    element.currentTime = start;
    stopAt.current = end;
    void element.play().catch(() => setPlayable(false));
  };

  // Raccourcis I / O / Espace (§7.4), hors des champs de saisie et des boutons.
  const shortcuts = useRef({ togglePlay, markStart, markEnd });
  useEffect(() => {
    shortcuts.current = { togglePlay, markStart, markEnd };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || isTyping(event.target)) return;
      if (document.querySelector('dialog[open]')) return;
      const key = event.key.toLowerCase();
      if (key === ' ') {
        event.preventDefault();
        shortcuts.current.togglePlay();
      } else if (key === 'i') shortcuts.current.markStart();
      else if (key === 'o') shortcuts.current.markEnd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const startError = start >= end ? t('trimmer.startAfterEnd') : undefined;
  const endError =
    end > duration + 0.01
      ? t('trimmer.endAfterDuration', { duration: formatTimecode(duration) })
      : undefined;
  const dir = chosenDir ?? suggestedDir(settings, systemDefault, { category: 'video' });
  const canExport = !startError && !endError && end - start >= 0.1 && !submitting;

  const exportClip = () => {
    if (!canExport) return;
    setSubmitting(true);
    invoke('trimmer:add', {
      source: probe.path,
      start,
      end,
      mode,
      dir: nextToSource ? null : dir,
    })
      .then(() => toast.show({ title: t('trimmer.added'), tone: 'success' }))
      .catch((error: unknown) =>
        toast.show({
          title: t('trimmer.addError'),
          message: error instanceof Error ? error.message : undefined,
          tone: 'danger',
        }),
      )
      .finally(() => setSubmitting(false));
  };

  const mediaEvents = {
    ref: (element: HTMLMediaElement | null) => {
      mediaRef.current = element;
    },
    src: media.url,
    preload: 'metadata' as const,
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onEnded: () => setPlaying(false),
    onError: () => setPlayable(false),
    onTimeUpdate: (event: { currentTarget: HTMLMediaElement }) => {
      const limit = stopAt.current;
      if (limit !== null && event.currentTarget.currentTime >= limit) {
        event.currentTarget.pause();
        stopAt.current = null;
      }
    },
  };

  return (
    <section className={styles.editor} aria-label={probe.name}>
      <div className={styles.fileBar}>
        <div className={styles.fileInfo}>
          <strong className={styles.fileName} title={probe.path}>
            {probe.name}
          </strong>
          <span className={transferStyles.muted}>
            {[
              formatDuration(duration),
              probe.video ? `${probe.video.width}×${probe.video.height}` : null,
              formatBytes(probe.size, i18n.language),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
        <Button size="sm" onClick={onChange}>
          {t('trimmer.change')}
        </Button>
      </div>

      {probe.video ? (
        <div className={styles.player}>
          {playable ? (
            // Les sous-titres ne sont pas gérés : le lecteur sert seulement à repérer l'extrait.
            <video {...mediaEvents} className={styles.video} />
          ) : (
            <p className={transferStyles.muted}>{t('trimmer.noPreview')}</p>
          )}
        </div>
      ) : playable ? (
        <audio {...mediaEvents} />
      ) : (
        <p className={transferStyles.muted}>{t('trimmer.noPreview')}</p>
      )}

      <Timeline
        duration={duration}
        start={start}
        end={end}
        thumbnails={thumbnails}
        peaks={peaks}
        mediaRef={mediaRef}
        onRangeChange={setRange}
      />
      {loading.thumbnails || loading.waveform ? (
        <div className={styles.loading}>
          <ProgressBar
            label={loading.waveform ? t('trimmer.waveformLoading') : t('trimmer.thumbnailsLoading')}
          />
          <span className={transferStyles.muted}>
            {loading.waveform ? t('trimmer.waveformLoading') : t('trimmer.thumbnailsLoading')}
          </span>
        </div>
      ) : waveformError ? (
        <p className={transferStyles.errorText}>{t('trimmer.waveformError')}</p>
      ) : null}

      <div className={styles.controls}>
        <Button
          variant="primary"
          icon={playing ? <Pause {...ICON} /> : <Play {...ICON} />}
          disabled={!playable}
          onClick={togglePlay}
        >
          {playing ? t('trimmer.pause') : t('trimmer.play')}
        </Button>
        <Button icon={<SkipBack {...ICON} />} disabled={!playable} onClick={markStart}>
          {t('trimmer.setStart')}
        </Button>
        <Button icon={<SkipForward {...ICON} />} disabled={!playable} onClick={markEnd}>
          {t('trimmer.setEnd')}
        </Button>
        <Button icon={<Play {...ICON} />} disabled={!playable} onClick={playClip}>
          {t('trimmer.playClip')}
        </Button>
      </div>
      <p className={transferStyles.muted}>{t('trimmer.shortcuts')}</p>

      <div className={styles.times}>
        <TimeField
          label={t('trimmer.start')}
          value={start}
          error={startError}
          onCommit={(value) => value !== undefined && setStart(round(Math.max(0, value)))}
        />
        <TimeField
          label={t('trimmer.end')}
          value={end}
          error={endError}
          onCommit={(value) => value !== undefined && setEnd(round(value))}
        />
        <p className={`${styles.clipDuration} tabular`} role="status">
          {t('trimmer.clipDuration', { duration: formatTimecode(Math.max(0, end - start)) })}
        </p>
      </div>

      <div className={styles.exportPanel}>
        <RadioGroup
          label={t('trimmer.mode')}
          value={mode}
          onValueChange={setMode}
          options={(['fast', 'precise'] as const).map((value) => ({
            value,
            label: t(`trimmer.modes.${value}`),
          }))}
        />
        <Checkbox
          label={t('trimmer.nextToSource')}
          checked={nextToSource}
          onChange={(event) => setNextToSource(event.target.checked)}
        />
        {nextToSource ? null : (
          <DirectoryField value={dir} recent={settings.recentDirs} onChange={setChosenDir} />
        )}
        <div>
          <Button
            variant="primary"
            icon={<Scissors {...ICON} />}
            disabled={!canExport}
            onClick={exportClip}
          >
            {t('trimmer.export')}
          </Button>
        </div>
      </div>
    </section>
  );
}
