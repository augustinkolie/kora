import { brand, buildCsp } from '@app/shared';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Injecte la CSP (stricte en production, ouverte au seul serveur Vite en dev) et le titre. */
function securityHeaders(): Plugin {
  let mode: 'production' | 'development' = 'production';
  return {
    name: 'app-security-headers',
    configResolved(config) {
      mode = config.command === 'serve' ? 'development' : 'production';
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return {
          html: html.replace('%APP_PRODUCT_NAME%', brand.productName),
          tags: [
            {
              tag: 'meta',
              attrs: { 'http-equiv': 'Content-Security-Policy', content: buildCsp(mode) },
              injectTo: 'head-prepend',
            },
          ],
        };
      },
    },
  };
}

export default defineConfig({
  // Chemins relatifs : l'UI construite est chargée depuis les ressources (loadFile).
  base: './',
  plugins: [react(), securityHeaders()],
  server: {
    port: 5173,
    strictPort: true,
    host: 'localhost',
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome130',
    // Aucune ressource inlinée en data: (les polices doivent rester en font-src 'self').
    assetsInlineLimit: 0,
    sourcemap: false,
  },
});
