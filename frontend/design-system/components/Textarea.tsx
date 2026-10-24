import type { Ref, TextareaHTMLAttributes } from 'react';
import { Field, fieldStyles } from './Field';
import { cx } from './cx';

export interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label: string;
  hint?: string;
  error?: string;
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({ label, hint, error, className, ...rest }: TextareaProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(a11y) => (
        <textarea
          className={cx(fieldStyles.control, fieldStyles.textarea, className)}
          {...a11y}
          {...rest}
        />
      )}
    </Field>
  );
}
