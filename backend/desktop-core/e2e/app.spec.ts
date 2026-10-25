import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoLoggedErrors } from './helpers/log';

// Démarre l'application construite (dist/ + build de desktop-ui) avec un dossier de données isolé.
// Dossier du paquet : Electron lit package.json (version, main → dist/main.cjs).
const appDir = join(__dirname, '..');

let app: ElectronApplication;
let page: Page;
let userData: string;
let startupMs: number;

// Environnement de lancement : dossier de données isolé, UI construite, et jamais
// ELECTRON_RUN_AS_NODE (posé par VS Code, il ferait tourner Electron comme un simple Node).
function launchEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  }
  return { ...env, APP_USER_DATA_DIR: userData, APP_UI_URL: '' };
}

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'e2e-'));
  const started = Date.now();
  app = await electron.launch({
    args: [appDir],
    env: launchEnv(),
  });
  page = await app.firstWindow();
  await page.getByRole('navigation').waitFor();
  startupMs = Date.now() - started;
});

test.afterAll(async () => {
  await app?.close();
  expectNoLoggedErrors(userData);
  rmSync(userData, { recursive: true, force: true });
});

test('démarre en moins de 2,5 s avec une fenêtre sécurisée', async () => {
  expect(startupMs).toBeLessThan(2500);
  // Le frontend n'a accès ni à Node (nodeIntegration: false, sandbox) ni à autre chose que le pont,
  // exposé par contextBridge (qui n'existe qu'avec contextIsolation: true).
  const exposed = await page.evaluate(() => ({
    require: typeof (globalThis as { require?: unknown }).require,
    process: typeof (globalThis as { process?: unknown }).process,
    bridge: Object.keys((window as unknown as { bridge: object }).bridge).sort(),
  }));
  expect(exposed).toEqual({ require: 'undefined', process: 'undefined', bridge: ['invoke', 'on'] });
});

test('la CSP de production est stricte', async () => {
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toContain('unsafe-inline');
});

test('navigue entre tous les modules', async () => {
  const nav = page.getByRole('navigation');
  const links = nav.getByRole('link');
  const count = await links.count();
  expect(count).toBeGreaterThanOrEqual(11);
  for (let index = 0; index < count; index += 1) {
    const link = links.nth(index);
    const name = (await link.getAttribute('data-module')) ?? '';
    await link.click();
    if (name === 'media') {
      // Message sur les droits d'auteur à la première ouverture du module Médias (Phase 4).
      await page
        .getByRole('dialog', { name: 'Avant de télécharger' })
        .getByRole('button', { name: 'J’ai compris' })
        .click();
    }
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('main h1')).toBeVisible();
    expect(page.url()).toContain(`#/${name}`);
  }
});

test('la page Aide affiche la version du paquet', async () => {
  const { version } = JSON.parse(readFileSync(join(appDir, 'package.json'), 'utf8')) as {
    version: string;
  };
  await page.locator('[data-module="help"]').click();
  await expect(page.getByText(`Version ${version}`)).toBeVisible();
});

test('Ctrl+K ouvre la palette et navigue', async () => {
  await page.keyboard.press('Control+K');
  const input = page.getByRole('combobox');
  await expect(input).toBeFocused();
  await input.fill('regl');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/settings/);
});

test('le thème change et persiste après redémarrage', async () => {
  await page.goto(page.url().replace(/#.*$/, '#/settings'));
  await page.getByRole('radio', { name: /clair/i }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('radio', { name: /sombre/i }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await app.close();
  app = await electron.launch({
    args: [appDir],
    env: launchEnv(),
  });
  page = await app.firstWindow();
  await page.getByRole('navigation').waitFor();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
