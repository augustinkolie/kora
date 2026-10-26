// Critère de fin de la Phase 9 : Lighthouse mobile ≥ 90 en performance, accessibilité et SEO,
// mesuré sur le site construit servi en local, avec le Chromium de Playwright.
// Usage : pnpm --filter @app/site build && pnpm --filter @app/site lighthouse
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';

const PORT = 3405;
const MIN = 0.9;
// La page « merci » du paiement n'est pas mesurée : exclue de l'indexation (SEO) à dessein.
const pages =
  process.argv.length > 2
    ? process.argv.slice(2)
    : [
        '/fr/',
        '/en/',
        '/fr/features/',
        '/fr/download/',
        '/fr/pricing/',
        '/fr/checkout/',
        '/fr/recover/',
        '/fr/extension/',
        '/fr/privacy/',
        '/fr/terms/',
        '/fr/contact/',
        '/en/pricing/',
      ];
const report = new URL('../.lighthouse/', import.meta.url);

const server = spawn(
  process.execPath,
  [new URL('./serve.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')],
  {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
);
await new Promise((resolve) => server.stdout.once('data', resolve));

const chrome = await chromeLauncher.launch({
  chromePath: chromium.executablePath(),
  chromeFlags: ['--headless=new', '--no-sandbox'],
});
mkdirSync(report, { recursive: true });
let failed = false;
try {
  for (const page of pages) {
    const result = await lighthouse(`http://127.0.0.1:${PORT}${page}`, {
      port: chrome.port,
      output: 'html',
      onlyCategories: ['performance', 'accessibility', 'seo', 'best-practices'],
      formFactor: 'mobile',
      logLevel: 'error',
    });
    const scores = Object.fromEntries(
      Object.entries(result.lhr.categories).map(([id, category]) => [id, category.score ?? 0]),
    );
    const ok = ['performance', 'accessibility', 'seo'].every((id) => scores[id] >= MIN);
    failed ||= !ok;
    const name = page.replaceAll('/', '_').replace(/^_|_$/g, '') || 'root';
    writeFileSync(new URL(`${name}.html`, report), result.report);
    writeFileSync(new URL(`${name}.json`, report), JSON.stringify(result.lhr));
    console.log(
      `${ok ? 'OK ' : 'ÉCHEC'} ${page.padEnd(16)} ` +
        Object.entries(scores)
          .map(([id, score]) => `${id} ${Math.round(score * 100)}`)
          .join(' · '),
    );
    const metrics = [
      'first-contentful-paint',
      'largest-contentful-paint',
      'total-blocking-time',
      'cumulative-layout-shift',
      'speed-index',
    ]
      .map(
        (id) =>
          `${id
            .split('-')
            .map((word) => word[0])
            .join('')
            .toUpperCase()} ${result.lhr.audits[id]?.displayValue ?? '?'}`,
      )
      .join(' · ');
    console.log(`      ${metrics}`);
    for (const audit of Object.values(result.lhr.audits)) {
      if (audit.score !== null && audit.score < 0.9 && audit.scoreDisplayMode === 'binary') {
        console.log(`      ↳ ${audit.id} : ${audit.title}`);
      }
    }
  }
} finally {
  await chrome.kill();
  server.kill();
}
if (failed) {
  console.error(`Au moins une page sous ${MIN * 100} (rapports dans frontend/site/.lighthouse/).`);
  process.exit(1);
}
