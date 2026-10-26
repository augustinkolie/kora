/**
 * Thème du système, appliqué avant le premier affichage (aucun clignotement) ; les couleurs de
 * chaque thème sont dans tokens.css. Sans JavaScript : thème sombre, celui de l'application.
 */
export const themeScript = `(() => {
  const media = matchMedia('(prefers-color-scheme: light)');
  const apply = () => { document.documentElement.dataset.theme = media.matches ? 'light' : 'dark'; };
  apply();
  media.addEventListener('change', apply);
})();`;
