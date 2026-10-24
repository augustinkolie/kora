import type { ResolvedTheme, ThemePreference } from '@app/shared';
import { useEffect, useState } from 'react';
import { i18n } from '../i18n';
import { useModestMode, useSettings } from '../stores/settings';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Thème effectif : en automatique, suit le système (Electron reflète `nativeTheme`). */
export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

function useSystemPrefersDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia(DARK_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => setDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return dark;
}

/** Applique thème, langue et mode PC modeste à la racine du document. */
export function useApplyPreferences(): void {
  const theme = useSettings((state) => state.settings.theme);
  const language = useSettings((state) => state.settings.language);
  const modest = useModestMode();
  const systemDark = useSystemPrefersDark();
  const resolved = resolveTheme(theme, systemDark);

  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
  }, [resolved]);

  useEffect(() => {
    document.documentElement.dataset.modest = String(modest);
  }, [modest]);

  useEffect(() => {
    document.documentElement.lang = language;
    if (i18n.language !== language) void i18n.changeLanguage(language);
  }, [language]);
}
