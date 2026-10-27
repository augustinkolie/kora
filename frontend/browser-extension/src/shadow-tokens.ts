/**
 * Tokens du design system pour un Shadow DOM : `:root` (page) devient `:host` (hôte du bouton),
 * `:root[data-theme='light']` devient `:host([data-theme='light'])`. Utilisé à la construction :
 * aucune couleur n'est recopiée à la main hors de tokens.css.
 */
export function tokensForShadow(tokens: string): string {
  return tokens.replace(/:root\[([^\]]+)\]/g, ':host([$1])').replace(/:root/g, ':host');
}
