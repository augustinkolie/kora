import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import styles from './Tooltip.module.css';

export interface TooltipProps {
  content: string;
  placement?: 'top' | 'bottom' | 'right';
  /** Élément déclencheur : doit être focalisable (bouton, lien…). */
  children: ReactNode;
}

const HOVER_DELAY = 400;

/**
 * Info-bulle affichée au survol (après un court délai) et au focus clavier, fermée par Échap.
 * Reliée au déclencheur par `aria-describedby` sur le conteneur.
 */
export function Tooltip({ content, placement = 'top', children }: TooltipProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = (delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setVisible(true), delay);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setVisible(false);
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  return (
    <span
      className={styles.anchor}
      aria-describedby={visible ? id : undefined}
      onPointerEnter={() => show(HOVER_DELAY)}
      onPointerLeave={hide}
      onFocus={() => show(0)}
      onBlur={hide}
    >
      {children}
      {visible ? (
        <span id={id} role="tooltip" className={`${styles.tooltip} ${styles[placement]}`}>
          {content}
        </span>
      ) : null}
    </span>
  );
}
