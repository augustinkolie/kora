import { useId } from 'react';
import styles from './RadioGroup.module.css';

export interface RadioOption<T extends string> {
  value: T;
  label: string;
  /** Détail aligné à droite (taille, durée…), en chiffres tabulaires. */
  detail?: string;
  disabled?: boolean;
}

export interface RadioGroupProps<T extends string> {
  /** Nom accessible du groupe (légende). */
  label: string;
  /** Légende masquée quand le contexte la rend évidente (onglet, titre). */
  hideLabel?: boolean;
  options: readonly RadioOption<T>[];
  value: T | null;
  onValueChange: (value: T) => void;
}

/**
 * Choix unique en liste : boutons radio natifs (flèches du clavier, lecteurs d'écran du
 * système), une ligne par option avec son détail.
 */
export function RadioGroup<T extends string>({
  label,
  hideLabel = false,
  options,
  value,
  onValueChange,
}: RadioGroupProps<T>) {
  const name = useId();
  return (
    <fieldset className={styles.group}>
      <legend className={hideLabel ? styles.hiddenLegend : styles.legend}>{label}</legend>
      <div className={styles.options}>
        {options.map((option) => {
          const id = `${name}-${option.value}`;
          return (
            <label
              key={option.value}
              htmlFor={id}
              className={styles.option}
              data-checked={option.value === value ? 'true' : undefined}
              data-disabled={option.disabled ? 'true' : undefined}
            >
              <input
                id={id}
                type="radio"
                name={name}
                className={styles.input}
                value={option.value}
                checked={option.value === value}
                disabled={option.disabled}
                onChange={() => onValueChange(option.value)}
              />
              <span className={styles.dot} aria-hidden="true" />
              <span className={styles.label}>{option.label}</span>
              {option.detail ? (
                <span className={`${styles.detail} tabular`}>{option.detail}</span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
