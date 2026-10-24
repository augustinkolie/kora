import { Check } from 'lucide-react';
import { useId, type InputHTMLAttributes, type Ref } from 'react';
import styles from './Checkbox.module.css';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'id'> {
  label: string;
  description?: string;
  ref?: Ref<HTMLInputElement>;
}

/** Case à cocher native (clavier et lecteurs d'écran du système), dessinée par les tokens. */
export function Checkbox({ label, description, disabled, ...rest }: CheckboxProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = description ? `${id}-description` : undefined;
  return (
    <label className={styles.wrapper} htmlFor={id} data-disabled={disabled ? 'true' : undefined}>
      <input
        id={id}
        type="checkbox"
        className={styles.input}
        disabled={disabled}
        // Le nom accessible est le libellé seul ; la description est annoncée à part.
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        {...rest}
      />
      <span className={styles.box} aria-hidden="true">
        <span className={styles.check}>
          <Check size={14} strokeWidth={2.5} />
        </span>
      </span>
      <span className={styles.text}>
        <span id={labelId} className={styles.label}>
          {label}
        </span>
        {description ? (
          <span id={descriptionId} className={styles.description}>
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}
