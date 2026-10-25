// Critère de fin de la Phase 2 : une tâche factice (processus qui compte jusqu'à 100) apparaît,
// progresse, se met en pause, reprend, s'annule, et survit à un redémarrage brutal.
// Page /dev/jobs : présente dans le build de test (mode e2e), absente de l'application publiée.
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoLoggedErrors } from './helpers/log';

const appDir = join(__dirname, '..');
let userData: string;
let app: ElectronApplication;
let page: Page;

function launchEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  }
  return { ...env, APP_USER_DATA_DIR: userData, APP_UI_URL: '' };
}

async function launch() {
  app = await electron.launch({ args: [appDir], env: launchEnv() });
  page = await app.firstWindow();
  await page.getByRole('navigation').waitFor();
  await page.evaluate(() => (location.hash = '#/dev/jobs'));
  await expect(page.getByRole('heading', { name: 'Tâches de test' })).toBeVisible();
}

/**
 * Arrêt brutal de toute l'application, comme une coupure de courant : processus principal et
 * processus annexes (rendu, GPU, outils lancés) tués d'un coup, sans aucun nettoyage.
 */
async function powerCut() {
  const pid = app.process().pid!;
  if (process.platform === 'win32') {
    execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    process.kill(pid, 'SIGKILL');
  }
  await new Promise((resolve) => app.process().once('exit', resolve));
  await new Promise((resolve) => setTimeout(resolve, 500));
}

const rows = () => page.getByRole('table', { name: 'Tâches' }).getByRole('row');
const row = (title: string) => rows().filter({ hasText: title });
const statusOf = (target: Locator) =>
  target.locator('[data-job-status]').getAttribute('data-job-status');
const percentOf = async (target: Locator) =>
  Number((await target.getByRole('progressbar').getAttribute('aria-valuenow')) ?? 0);

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'e2e-jobs-'));
  await launch();
});

// Diagnostic en cas d'échec : état réel du backend (par IPC) et fin du journal de l'application.
// Playwright impose la déstructuration du premier argument (aucune fixture utilisée ici).
// eslint-disable-next-line no-empty-pattern
test.afterEach(async ({}, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  const backend = await page
    .evaluate(() =>
      (window as unknown as { bridge: { invoke: (c: string) => Promise<unknown> } }).bridge.invoke(
        'jobs:list',
      ),
    )
    .catch((error: unknown) => `indisponible : ${String(error)}`);
  const log = (() => {
    try {
      return readFileSync(join(userData, 'logs', 'main.log'), 'utf8')
        .split(/\r?\n/)
        .slice(-40);
    } catch {
      return ['journal illisible'];
    }
  })();
  await testInfo.attach('diagnostic', {
    body: JSON.stringify({ backend, log }, null, 2),
    contentType: 'application/json',
  });
});

test.afterAll(async () => {
  await app?.close();
  expectNoLoggedErrors(userData);
  rmSync(userData, { recursive: true, force: true });
});

test('la tâche apparaît, progresse et se termine à 100 %', async () => {
  await page.getByRole('button', { name: 'Compteur 10 s', exact: true }).click();
  const job = row('Compteur de test n° 1');
  await expect(job).toBeVisible();
  await expect.poll(() => statusOf(job)).toBe('running');
  await expect.poll(() => percentOf(job), { timeout: 10_000 }).toBeGreaterThan(10);
  await expect.poll(() => statusOf(job), { timeout: 20_000 }).toBe('completed');
  expect(await percentOf(job)).toBe(100);
});

test('pause, reprise depuis le même pourcentage, puis annulation', async () => {
  await page.getByRole('button', { name: 'Compteur 30 s', exact: true }).click();
  const job = row('Compteur de test n° 2');
  await expect.poll(() => percentOf(job), { timeout: 15_000 }).toBeGreaterThan(5);

  await job.getByRole('button', { name: /Mettre en pause/ }).click();
  await expect.poll(() => statusOf(job)).toBe('paused');
  const pausedAt = await percentOf(job);
  await page.waitForTimeout(1500);
  expect(await percentOf(job)).toBe(pausedAt);

  await job.getByRole('button', { name: /Reprendre/ }).click();
  await expect.poll(() => statusOf(job)).toBe('running');
  await expect.poll(() => percentOf(job), { timeout: 10_000 }).toBeGreaterThan(pausedAt);
  // Reprise là où elle s'était arrêtée, pas depuis zéro.
  expect(await percentOf(job)).toBeLessThan(pausedAt + 20);

  await job.getByRole('button', { name: /Annuler/ }).click();
  await expect.poll(() => statusOf(job)).toBe('canceled');
  await job.getByRole('button', { name: /Retirer/ }).click();
  await expect(job).toHaveCount(0);
});

test('échec expliqué, puis relance', async () => {
  await page.getByRole('button', { name: 'Compteur qui échoue à 40 %', exact: true }).click();
  const job = row('Compteur de test n° 2');
  await expect.poll(() => statusOf(job), { timeout: 15_000 }).toBe('failed');
  await expect(job).toContainText('échec simulé à 40 %');
  await job.getByRole('button', { name: /Relancer/ }).click();
  await expect.poll(() => statusOf(job)).not.toBe('failed');
});

test('arrêt brutal pendant une tâche : retrouvée en pause, puis menée à son terme', async () => {
  test.setTimeout(120_000);
  // Option désactivée : la tâche doit être retrouvée en pause, sans reprise automatique.
  await page.evaluate(() => (location.hash = '#/settings'));
  const resumeSwitch = page.getByRole('switch', {
    name: 'Reprendre les tâches non terminées au démarrage',
  });
  await resumeSwitch.click();
  await expect(resumeSwitch).toHaveAttribute('aria-checked', 'false');
  await page.evaluate(() => (location.hash = '#/dev/jobs'));

  await page.getByRole('button', { name: 'Compteur 30 s', exact: true }).click();
  const title = 'Compteur de test n° 3';
  // Au-delà de 5 s : au moins un enregistrement de la progression en base (§6).
  await expect.poll(() => percentOf(row(title)), { timeout: 20_000 }).toBeGreaterThan(25);

  await powerCut();

  await launch();
  const job = row(title);
  await expect.poll(() => statusOf(job)).toBe('paused');
  const savedAt = await percentOf(job);
  expect(savedAt).toBeGreaterThan(10);

  await job.getByRole('button', { name: /Reprendre/ }).click();
  await expect.poll(() => statusOf(job), { timeout: 40_000 }).toBe('completed');
});

test('arrêt brutal avec l’option active : la tâche reprend seule', async () => {
  test.setTimeout(120_000);
  await page.evaluate(() => (location.hash = '#/settings'));
  const resumeSwitch = page.getByRole('switch', {
    name: 'Reprendre les tâches non terminées au démarrage',
  });
  await resumeSwitch.click();
  await expect(resumeSwitch).toHaveAttribute('aria-checked', 'true');
  await page.evaluate(() => (location.hash = '#/dev/jobs'));

  await page.getByRole('button', { name: 'Compteur 30 s', exact: true }).click();
  const title = 'Compteur de test n° 4';
  await expect.poll(() => percentOf(row(title)), { timeout: 20_000 }).toBeGreaterThan(25);
  await powerCut();

  await launch();
  const job = row(title);
  await expect.poll(() => statusOf(job), { timeout: 10_000 }).toBe('running');
  await expect.poll(() => statusOf(job), { timeout: 40_000 }).toBe('completed');
});
