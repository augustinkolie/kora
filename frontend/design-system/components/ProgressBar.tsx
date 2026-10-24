import styles from './ProgressBar.module.css';

export interface ProgressBarProps {
  /** Nom accessible (ex. le nom du fichier). */
  label: string;
  /** Avancement entre 0 et 1 ; absent = indéterminé. */
  value?: number;
  tone?: 'accent' | 'success' | 'danger' | 'paused';
  /** Texte lu par les lecteurs d'écran (ex. « 42 %, 1,2 Mo/s »). */
  valueText?: string;
}

export function ProgressBar({ label, value, tone = 'accent', valueText }: ProgressBarProps) {
  const indeterminate = value === undefined;
  const ratio = indeterminate ? 0 : Math.min(1, Math.max(0, value));
  const classes = [
    styles.track,
    tone !== 'accent' && styles[tone],
    indeterminate && styles.indeterminate,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(ratio * 100)}
      aria-valuetext={valueText}
      className={classes}
    >
      {/* Mise à l'échelle par transform : aucune relayout pendant la progression. */}
      <div
        className={styles.fill}
        style={indeterminate ? undefined : { transform: `scaleX(${ratio})` }}
      />
    </div>
  );
}
