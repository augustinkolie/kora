import type { InputHTMLAttributes, Ref } from 'react';
import { Field, fieldStyles } from './Field';
import { cx } from './cx';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  hint?: string;
  error?: string;
  ref?: Ref<HTMLInputElement>;
}

export function Input({ label, hint, error, className, ...rest }: InputProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(a11y) => <input className={cx(fieldStyles.control, className)} {...a11y} {...rest} />}
    </Field>
  );
}
