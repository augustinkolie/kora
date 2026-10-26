import { formatTimecode } from '@app/shared/timecode';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { useTranslation } from 'react-i18next';
import styles from './trimmer.module.css';

export interface TimelineProps {
  duration: number;
  start: number;
  end: number;
  thumbnails: readonly { time: number; url: string }[];
  peaks: readonly number[];
  /** Lecteur dont la position est suivie (tête de lecture) et modifiée (clic sur la timeline). */
  mediaRef: RefObject<HTMLMediaElement | null>;
  onRangeChange: (start: number, end: number) => void;
}

const MIN_GAP = 0.1;
const round = (value: number) => Math.round(value * 100) / 100;

/** Dessine la forme d'onde en barres de couleur unie (couleur CSS du canvas, jamais en dur). */
function drawWaveform(canvas: HTMLCanvasElement, peaks: readonly number[]): void {
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.clearRect(0, 0, width, height);
  if (peaks.length === 0) return;
  context.fillStyle = getComputedStyle(canvas).color;
  const middle = height / 2;
  // Une barre par pixel : maximum des pics couverts par ce pixel.
  for (let x = 0; x < width; x += 1) {
    const from = Math.floor((x * peaks.length) / width);
    const to = Math.max(from + 1, Math.floor(((x + 1) * peaks.length) / width));
    let peak = 0;
    for (let index = from; index < to && index < peaks.length; index += 1) {
      peak = Math.max(peak, peaks[index] ?? 0);
    }
    const bar = Math.max(ratio, peak * (height - 2 * ratio));
    context.fillRect(x, middle - bar / 2, 1, bar);
  }
}

/**
 * Timeline du module Découpage (§7.4) : miniatures, forme d'onde (canvas), extrait sélectionné
 * avec deux poignées (souris et clavier), tête de lecture. La tête de lecture est déplacée hors
 * de React à chaque image : la forme d'onde n'est jamais redessinée pendant la lecture.
 */
export function Timeline({
  duration,
  start,
  end,
  thumbnails,
  peaks,
  mediaRef,
  onRangeChange,
}: TimelineProps) {
  const { t } = useTranslation();
  const trackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<'start' | 'end' | 'seek' | null>(null);
  const percent = (time: number) => `${(Math.min(Math.max(time, 0), duration) / duration) * 100}%`;

  // Forme d'onde : dessinée à l'arrivée des pics et quand la largeur change.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    drawWaveform(canvas, peaks);
    const observer = new ResizeObserver(() => drawWaveform(canvas, peaks));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [peaks]);

  // Tête de lecture : suit le lecteur à chaque image pendant la lecture seulement (aucune boucle
  // à l'arrêt, §14), sans re-rendu React.
  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return undefined;
    let frame = 0;
    const place = () => {
      const playhead = playheadRef.current;
      if (playhead && duration > 0) {
        playhead.style.left = `${(Math.min(Math.max(media.currentTime, 0), duration) / duration) * 100}%`;
      }
    };
    const tick = () => {
      place();
      frame = requestAnimationFrame(tick);
    };
    const play = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      place();
    };
    media.addEventListener('play', play);
    media.addEventListener('pause', stop);
    media.addEventListener('ended', stop);
    media.addEventListener('seeked', place);
    media.addEventListener('loadedmetadata', place);
    place();
    if (!media.paused) play();
    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener('play', play);
      media.removeEventListener('pause', stop);
      media.removeEventListener('ended', stop);
      media.removeEventListener('seeked', place);
      media.removeEventListener('loadedmetadata', place);
    };
  }, [duration, mediaRef]);

  const timeAt = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return 0;
    const box = track.getBoundingClientRect();
    return round(Math.min(Math.max((clientX - box.left) / box.width, 0), 1) * duration);
  };

  const move = (target: 'start' | 'end' | 'seek', time: number) => {
    if (target === 'start') onRangeChange(Math.min(time, end - MIN_GAP), end);
    else if (target === 'end') onRangeChange(start, Math.max(time, start + MIN_GAP));
    else if (mediaRef.current) mediaRef.current.currentTime = time;
  };

  // Un seul gestionnaire : la cible (poignée ou piste) est lue sur l'élément.
  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const target = event.currentTarget.dataset.target;
    if (target !== 'start' && target !== 'end' && target !== 'seek') return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(target);
    move(target, timeAt(event.clientX));
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    if (dragging) move(dragging, timeAt(event.clientX));
  };
  const onPointerUp = () => setDragging(null);

  const onHandleKey = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.currentTarget.dataset.target === 'end' ? 'end' : 'start';
    const value = target === 'start' ? start : end;
    const step = event.shiftKey ? 1 : 0.1;
    const moves: Record<string, number> = {
      ArrowLeft: value - step,
      ArrowDown: value - step,
      ArrowRight: value + step,
      ArrowUp: value + step,
      PageDown: value - 10,
      PageUp: value + 10,
      Home: 0,
      End: duration,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    move(target, round(Math.min(Math.max(next, 0), duration)));
  };

  const handle = (target: 'start' | 'end') => {
    const value = target === 'start' ? start : end;
    return (
      <div
        role="slider"
        tabIndex={0}
        aria-label={t(target === 'start' ? 'trimmer.handleStart' : 'trimmer.handleEnd')}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration * 100) / 100}
        aria-valuenow={value}
        aria-valuetext={formatTimecode(value)}
        className={`${styles.handle} ${target === 'start' ? styles.handleStart : styles.handleEnd}`}
        style={{ left: percent(value) }}
        data-handle={target}
        data-target={target}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={onHandleKey}
      />
    );
  };

  return (
    <div className={styles.timeline} aria-label={t('trimmer.timeline')} role="group">
      <div
        ref={trackRef}
        className={styles.track}
        data-dragging={dragging ?? undefined}
        data-target="seek"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        {thumbnails.length > 0 ? (
          <div className={styles.thumbnails} aria-hidden="true">
            {thumbnails.map((thumb) => (
              <img key={thumb.url} src={thumb.url} alt="" draggable={false} />
            ))}
          </div>
        ) : null}
        <canvas ref={canvasRef} className={styles.waveform} aria-hidden="true" />
        <div
          className={styles.selection}
          style={{ left: percent(start), width: `calc(${percent(end)} - ${percent(start)})` }}
          aria-hidden="true"
        />
        <div ref={playheadRef} className={styles.playhead} aria-hidden="true" />
        {handle('start')}
        {handle('end')}
      </div>
    </div>
  );
}
