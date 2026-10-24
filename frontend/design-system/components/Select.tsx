import { ChevronDown } from 'lucide-react';
import type { Ref, SelectHTMLAttributes } from 'react';
import { Field, fieldStyles } from './Field';
import { cx } from './cx';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'id' | 'children'
> {
  label: string;
  options: readonly SelectOption[];
  hint?: string;
  error?: string;
  ref?: Ref<HTMLSelectElement>;
}

/** Liste native : accessibilité et navigation clavier du système. */
export function Select({ label, options, hint, error, className, ...rest }: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(a11y) => (
        <div className={fieldStyles.selectWrap}>
          <select
            className={cx(fieldStyles.control, fieldStyles.select, className)}
            {...a11y}
            {...rest}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </select>
          <span className={fieldStyles.selectIcon} aria-hidden="true">
            <ChevronDown size={16} strokeWidth={1.75} />
          </span>
        </div>
      )}
    </Field>
  );
}
