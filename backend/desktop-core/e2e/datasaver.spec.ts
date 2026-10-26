// Économie de données et réseau (Phase 7) de bout en bout, avec un serveur local.
// Critères de fin : budget de 50 Mo atteint → tout se met en pause ; une tâche « Plus tard »
// démarre seule à l'heure creuse ; réseau coupé → « Hors ligne » en moins de 35 s, reprise
// automatique au retour.
import type { DataSaverState, Job } from '@app/shared';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bufferBody, patternBody, startTestServer, type TestServer } from '../test/helpers/server';
import { bridgeInvoke, launchApp } from './helpers/app';
import { expectNoLoggedErrors } from './helpers/log';

const MB = 1024 * 1024;
let server: TestServer;
let userData: string;
let downloadDir: string;
let app: ElectronApplication;
let page: Page;

test.describe.configure({ mode: 'serial' });

const jobs = () => bridgeInvoke<Job[]>(page, 'jobs:list', { module: 'downloads' });
const jobNamed = async (name: string) => (await jobs()).find((job) => job.title === name);
const statusBar = () => page.getByRole('contentinfo', { name: 'Barre d’état' });
const add = (path: string) =>
  bridgeInvoke(page, 'downloads:add', { urls: [server.url(path)], dir: downloadDir, segments: 1 });

/** Heure locale « HH:MM » dans `minutes` minutes. */
function clockIn(minutes: number): string {
  const date = new Date(Date.now() + minutes * 60_000);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

test.beforeAll(async () => {
  // ~4 Mo/s : les 50 Mo du budget sont atteints en une douzaine de secondes.
  server = await startTestServer({
    files: {
      '/gros.bin': patternBody(80 * MB),
      '/lent.bin': patternBody(30 * MB),
      '/nuit.bin': patternBody(20 * MB),
    },
    fallback: (path) => (path === '/sonde' ? bufferBody(Buffer.from('ok')) : undefined),
    chunkSize: 64 * 1024,
    chunkDelayMs: 15,
  });
  userData = mkdtempSync(join(tmpdir(), 'e2e-datasaver-'));
  downloadDir = join(userData, 'Téléchargements');
  mkdirSync(downloadDir);
  // Sonde réseau sur le serveur local : sa coupure simule un câble débranché.
  ({ app, page } = await launchApp(userData, { APP_NETWORK_PROBE_URL: server.url('/sonde') }));
  await bridgeInvoke(page, 'settings:set', { downloadDir });
});

test.afterAll(async () => {
  await app?.close();
  await server?.close();
  expectNoLoggedErrors(userData);
  rmSync(userData, { recursive: true, force: true });
});

test('barre d’état branchée sur les vraies données', async () => {
  const bar = statusBar();
  await expect(bar).toContainText('En ligne');
  await expect(bar).toContainText('Data aujourd’hui 0');
  await expect(bar).toContainText('0 active');
  await expect(bar).not.toContainText('Aperçu');
});

test('critère : budget de 50 Mo atteint → téléchargements en pause, puis « Continuer quand même »', async () => {
  test.setTimeout(180_000);
  await page.locator('[data-module="datasaver"]').click();
  await page.getByLabel('Période').selectOption('day');
  await page.getByLabel('Montant').selectOption(String(50 * MB));
  await expect(page.locator('[data-budget]')).toContainText('sur 50 Mo');

  await page.locator('[data-module="downloads"]').click();
  await add('/gros.bin');
  // Alerte à 80 %, puis suspension à 100 %.
  await expect(page.getByText('Budget data presque atteint')).toBeVisible({ timeout: 60_000 });
  const banner = page.getByRole('status').filter({ hasText: 'Budget data atteint' });
  await expect(banner).toBeVisible({ timeout: 60_000 });
  await expect(statusBar()).toContainText('Budget atteint : en pause');
  await expect.poll(async () => (await jobNamed('gros.bin'))?.status).toBe('queued');

  // Plus rien ne part : aucune donnée reçue pendant la suspension.
  const state = await bridgeInvoke<DataSaverState>(page, 'datasaver:state');
  expect(state.budget.used).toBeGreaterThanOrEqual(50 * MB);
  expect(state.budget.used).toBeLessThan(56 * MB);
  const sent = server.bytesSent();
  await page.waitForTimeout(3000);
  expect(server.bytesSent() - sent).toBeLessThan(MB);
  test.info().annotations.push({
    type: 'budget',
    description: `pause à ${(state.budget.used / MB).toFixed(1)} Mo pour un budget de 50 Mo`,
  });

  await banner.getByRole('button', { name: 'Continuer quand même' }).click();
  await expect(banner).toHaveCount(0);
  await expect
    .poll(async () => (await jobNamed('gros.bin'))?.status, { timeout: 90_000 })
    .toBe('completed');
});

test('critère : une tâche « Plus tard » démarre seule à l’heure creuse', async () => {
  test.setTimeout(150_000);
  await add('/nuit.bin');
  // Tâche déjà en cours : « Plus tard » l'arrête et la remet en attente (fichier partiel gardé).
  await expect.poll(async () => (await jobNamed('nuit.bin'))?.status).toBe('running');
  const row = page.getByRole('row').filter({ has: page.locator('[data-download="nuit.bin"]') });
  await row.getByRole('button', { name: /Plus tard/ }).click();
  await expect(row).toContainText('Plus tard');
  await expect.poll(async () => (await jobNamed('nuit.bin'))?.later).toBe(true);

  // Heures creuses à partir de la prochaine minute : la tâche attend jusque-là.
  const start = clockIn(1);
  await bridgeInvoke(page, 'settings:set', {
    offPeakEnabled: true,
    offPeakStart: start,
    offPeakEnd: clockIn(3),
  });
  await expect(statusBar()).toContainText(`Heures creuses ${start}`);
  const [hours = 0, minutes = 0] = start.split(':').map(Number);
  const windowStart = new Date();
  windowStart.setHours(hours, minutes, 0, 0);
  if (windowStart.getTime() < Date.now() - 60_000) windowStart.setDate(windowStart.getDate() + 1);
  // En attente jusqu'au début de la plage (vérifié jusqu'à 2 s avant).
  while (Date.now() < windowStart.getTime() - 2000) {
    expect((await jobNamed('nuit.bin'))?.status).toBe('queued');
    await page.waitForTimeout(1000);
  }
  await expect
    .poll(async () => (await jobNamed('nuit.bin'))?.status, { timeout: 90_000, intervals: [500] })
    .toBe('completed');
  const job = await jobNamed('nuit.bin');
  expect(job?.finishedAt ?? 0).toBeGreaterThanOrEqual(windowStart.getTime());
  test.info().annotations.push({
    type: 'heures creuses',
    description: `plage à ${start}, terminée à ${new Date(job?.finishedAt ?? 0).toLocaleTimeString('fr-FR')}`,
  });
  await bridgeInvoke(page, 'settings:set', { offPeakEnabled: false });
});

test('critère : réseau coupé → « Hors ligne » en moins de 35 s, reprise automatique au retour', async () => {
  test.setTimeout(180_000);
  await add('/lent.bin');
  await expect.poll(async () => (await jobNamed('lent.bin'))?.status).toBe('running');
  await page.waitForTimeout(2000);

  const cut = Date.now();
  server.goOffline();
  await expect(statusBar()).toContainText('Hors ligne', { timeout: 35_000 });
  const detection = Date.now() - cut;
  await expect(
    page.getByRole('status').filter({ hasText: 'Les téléchargements reprendront seuls' }),
  ).toBeVisible();
  await expect.poll(async () => (await jobNamed('lent.bin'))?.status).toBe('queued');

  server.goOnline();
  const back = Date.now();
  await expect(statusBar()).not.toContainText('Hors ligne', { timeout: 30_000 });
  const recovery = Date.now() - back;
  await expect
    .poll(async () => (await jobNamed('lent.bin'))?.status, { timeout: 90_000 })
    .toBe('completed');
  test.info().annotations.push({
    type: 'réseau',
    description: `hors ligne détecté en ${(detection / 1000).toFixed(1)} s, retour détecté en ${(recovery / 1000).toFixed(1)} s`,
  });
  expect(detection).toBeLessThan(35_000);
});

test('page « Économie de données » : consommation et graphique des 30 jours', async () => {
  await page.locator('[data-module="datasaver"]').click();
  await expect(page.locator('[data-stat="today"]')).toContainText(/1\d\d\sMo/);
  const chart = page.getByRole('figure');
  await expect(chart).toContainText('au total sur 30 jours');
  // Tableau accessible : 30 lignes, aujourd'hui non nul.
  await expect(chart.locator('tbody tr')).toHaveCount(30);
  await expect(chart.locator('tbody tr').last()).not.toContainText(/^.*\s0\so$/);
});
