import styles from './Kbd.module.css';

export interface KbdProps {
  /** Touches de la combinaison, ex. `['Ctrl', 'K']`. */
  keys: readonly string[];
}

export function Kbd({ keys }: KbdProps) {
  return (
    <kbd className={styles.combo}>
      {keys.map((key) => (
        <kbd key={key} className={styles.kbd}>
          {key}
        </kbd>
      ))}
    </kbd>
  );
}
