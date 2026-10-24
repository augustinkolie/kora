import type { ThemePreference } from '@app/shared';
import { themes } from '@app/shared/settings-values';
import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './ThemeChoice.module.css';

const icons: Record<ThemePreference, LucideIcon> = { system: Monitor, light: Sun, dark: Moon };
const labelKeys = {
  system: 'settings.appearance.themeSystem',
  light: 'settings.appearance.themeLight',
  dark: 'settings.appearance.themeDark',
} as const;

/** Groupe de boutons radio natifs : flèches du clavier gérées par le système. */
export function ThemeChoice({
  value,
  onChange,
}: {
  value: ThemePreference;
  onChange: (value: ThemePreference) => void;
}) {
  const { t } = useTranslation();
  const name = useId();
  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.legend}>{t('settings.appearance.theme')}</legend>
      <div className={styles.options}>
        {themes.map((option) => {
          const Icon = icons[option];
          return (
            <label key={option} className={styles.option}>
              <input
                type="radio"
                name={name}
                value={option}
                checked={value === option}
                className={styles.input}
                onChange={() => onChange(option)}
              />
              <span className={styles.card}>
                <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                <span>{t(labelKeys[option])}</span>
              </span>
            </label>
          );
        })}
      </div>
      <p className={styles.hint}>{t('settings.appearance.themeSystemHint')}</p>
    </fieldset>
  );
}
