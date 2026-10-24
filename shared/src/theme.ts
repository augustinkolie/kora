/**
 * Fond de la fenêtre avant le premier rendu (évite un flash blanc au démarrage).
 * Miroir de `--bg` dans frontend/design-system/tokens.css : un test vérifie l'égalité.
 */
export const windowBackground = {
  dark: '#15120F',
  light: '#F3EDE3',
} as const;

export type ResolvedTheme = keyof typeof windowBackground;
