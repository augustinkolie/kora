import type { NextConfig } from 'next';

/**
 * Site vitrine (§11) : export statique (HTML, CSS, JS servis par n'importe quel hébergeur),
 * mêmes tokens et composants que l'application.
 */
const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@app/design-system', '@app/shared'],
  images: { unoptimized: true },
  // CSS du site (~20 Ko) inclus dans chaque page : aucune requête bloquante avant l'affichage.
  experimental: { inlineCss: true },
};

export default config;
