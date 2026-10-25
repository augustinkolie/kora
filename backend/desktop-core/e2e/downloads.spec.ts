// Module Téléchargements (Phase 3) de bout en bout, avec un serveur HTTP local.
// Critères de fin : un fichier de 1 Go reprend sans recommencer après une coupure brutale de
// l'application ; 1 000 tâches dans la liste restent fluides.
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { createReadStream, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  bufferBody,
  patternBody,
  patternByte,
  startTestServer,
  type TestServer,
} from '../test/helpers/server';
import { bridgeInvoke, launchApp, powerCut } from './helpers/app';
import { expectNoLoggedErrors } from './helpers/log';

const GIB = 1024 ** 3;
let slow: TestServer;
let fast: TestServer;
let userData: string;
let downloadDir: string;
let app: ElectronApplication;
let page: Page;

const row = (name: string) =>
  page.getByRole('row').filter({ has: page.locator(`[data-download="${name}"]`) });
const statusOf = (target: Locator) =>
  target.locator('[data-job-status]').getAttribute('data-job-status');
const percentOf = async (target: Locator) =>
  Number((await target.getByRole('progressbar').getAttribute('aria-valuenow')) ?? 0);

async function start() {
  ({ app, page } = await launchApp(userData));
  await page.locator('[data-module="downloads"]').click();
}

/** Vérifie le contenu téléchargé sans le charger en mémoire (motif déterministe du serveur). */
async function matchesPattern(path: string, size: number): Promise<boolean> {
  if (statSync(path).size !== size) return false;
  let offset = 0;
  for await (const chunk of createReadStream(path, {
    highWaterMark: 4 * 1024 * 1024,
  }) as AsyncIterable<Buffer>) {
    for (let index = 0; index < chunk.length; index += 4093) {
      if (chunk[index] !== patternByte(offset + index)) return false;
    }
    offset += chunk.length;
  }
  return offset === size;
}

test.beforeAll(async () => {
  slow = await startTestServer({
    files: {
      '/video.mp4': randomish(6 * 1024 * 1024),
      '/cours.pdf': Buffer.from('%PDF de test'),
      '/lent.zip': randomish(16 * 1024 * 1024),
    },
    fallback: (path) =>
      path.startsWith('/lot/') ? bufferBody(Buffer.alloc(32 * 1024, 7)) : undefined,
    chunkSize: 16 * 1024,
    chunkDelayMs: 20,
  });
  // ~25 Mo/s sur une connexion : ~40 s pour 1 Go, le temps de couper au milieu.
  fast = await startTestServer({
    files: { '/gros.bin': patternBody(GIB) },
    chunkSize: 256 * 1024,
    chunkDelayMs: 10,
  });
  userData = mkdtempSync(join(tmpdir(), 'e2e-downloads-'));
  downloadDir = join(userData, 'Téléchargements');
  mkdirSync(downloadDir, { recursive: true });
  await start();
  // Dossier de destination isolé (jamais le vrai dossier Téléchargements de l'utilisateur).
  await bridgeInvoke(page, 'settings:set', { downloadDir });
});

test.afterAll(async () => {
  await app?.close();
  await slow?.close();
  await fast?.close();
  expectNoLoggedErrors(userData);
  rmSync(userData, { recursive: true, force: true });
});

function randomish(size: number): Buffer {
  const data = Buffer.allocUnsafe(size);
  for (let index = 0; index < size; index += 1) data[index] = patternByte(index + 17);
  return data;
}

test('ajout de deux liens depuis l’interface, téléchargés jusqu’au bout', async () => {
  await expect(page.getByRole('heading', { name: 'Aucun téléchargement' })).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter des liens' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter des liens' });
  await dialog
    .getByLabel('Liens')
    .fill(`${slow.url('/video.mp4')}\n${slow.url('/cours.pdf')}\npas un lien`);
  await expect(dialog).toContainText('2 liens valides');
  await expect(dialog).toContainText('1 ligne n’est pas un lien valide.');
  await expect(dialog.getByLabel('Dossier')).toHaveValue(downloadDir);
  await dialog.getByRole('button', { name: 'Télécharger' }).click();
  await expect(page.getByText('2 téléchargements ajoutés.')).toBeVisible();

  await expect.poll(() => statusOf(row('cours.pdf')), { timeout: 20_000 }).toBe('completed');
  await expect.poll(() => statusOf(row('video.mp4')), { timeout: 30_000 }).toBe('completed');
  expect(statSync(join(downloadDir, 'video.mp4')).size).toBe(6 * 1024 * 1024);
});

test('filtres par état et par catégorie', async () => {
  await expect(page.getByRole('tab', { name: /Terminés\s*2/ })).toBeVisible();
  await page.getByLabel('Catégorie').selectOption('document');
  await expect(row('cours.pdf')).toBeVisible();
  await expect(row('video.mp4')).toHaveCount(0);
  await page.getByLabel('Catégorie').selectOption('all');
  await page.getByRole('tab', { name: /Échecs/ }).click();
  await expect(row('video.mp4')).toHaveCount(0);
  await page.getByRole('tab', { name: /Tous/ }).click();
});

test('copier le lien', async () => {
  await row('video.mp4')
    .getByRole('button', { name: /Copier le lien/ })
    .click();
  await expect(page.getByText('Lien copié.')).toBeVisible();
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(slow.url('/video.mp4'));
});

test('pause puis reprise d’un téléchargement en cours', async () => {
  await bridgeInvoke(page, 'downloads:add', {
    urls: [slow.url('/lent.zip')],
    dir: downloadDir,
    segments: 4,
  });
  const job = row('lent.zip');
  await expect.poll(() => percentOf(job), { timeout: 20_000 }).toBeGreaterThan(10);
  await job.getByRole('button', { name: /Mettre en pause/ }).click();
  await expect.poll(() => statusOf(job)).toBe('paused');
  await job.getByRole('button', { name: /Reprendre/ }).click();
  await expect.poll(() => statusOf(job), { timeout: 60_000 }).toBe('completed');
});

test('lien introuvable : échec expliqué dans la liste', async () => {
  await bridgeInvoke(page, 'downloads:add', {
    urls: [slow.url('/absent.iso')],
    dir: downloadDir,
    segments: 1,
  });
  const job = row('absent.iso');
  await expect.poll(() => statusOf(job), { timeout: 20_000 }).toBe('failed');
  await expect(job).toContainText('Le fichier est introuvable sur le serveur.');
});

test('suppression (sans le fichier) : retiré de la liste, fichier conservé', async () => {
  await row('cours.pdf')
    .getByRole('button', { name: /Supprimer/ })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Supprimer ce téléchargement ?' });
  await expect(dialog.getByRole('checkbox', { name: /corbeille/ })).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(row('cours.pdf')).toHaveCount(0);
  expect(statSync(join(downloadDir, 'cours.pdf')).size).toBeGreaterThan(0);
});

test('1 Go : coupure brutale de l’application à 30 %, reprise sans recommencer', async () => {
  test.setTimeout(300_000);
  await bridgeInvoke(page, 'downloads:add', {
    urls: [fast.url('/gros.bin')],
    dir: downloadDir,
    segments: 1,
  });
  const job = row('gros.bin');
  await expect
    .poll(() => percentOf(job), { timeout: 120_000, intervals: [200] })
    .toBeGreaterThanOrEqual(30);

  await powerCut(app);
  const sentAtCut = fast.bytesSent();
  // La coupure tombe bien au milieu du téléchargement.
  expect(sentAtCut).toBeGreaterThan(GIB * 0.25);
  expect(sentAtCut).toBeLessThan(GIB * 0.75);

  await start();
  // Option « Reprendre les tâches non terminées » active par défaut : reprise sans action.
  await expect
    .poll(() => statusOf(row('gros.bin')), { timeout: 240_000, intervals: [1000] })
    .toBe('completed');

  const resent = fast.bytesSent() - sentAtCut;
  expect(resent).toBeGreaterThan(0);
  test.info().annotations.push({
    type: 'reprise',
    description: `${Math.round(resent / 1024 ** 2)} Mo renvoyés après la coupure`,
  });
  // Moins de 80 % du fichier renvoyé : ce qui était déjà écrit n'a pas été retéléchargé.
  expect(resent).toBeLessThan(GIB * 0.8);
  expect(await matchesPattern(join(downloadDir, 'gros.bin'), GIB)).toBe(true);
  rmSync(join(downloadDir, 'gros.bin'), { force: true });
});

test('1 000 tâches dans la liste : défilement fluide', async () => {
  test.setTimeout(180_000);
  const before = await page.getByRole('row').count();
  for (const batch of [0, 1]) {
    await page.getByRole('button', { name: 'Ajouter des liens' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Ajouter des liens' });
    const links = Array.from({ length: 500 }, (_, n) =>
      slow.url(`/lot/fichier-${batch * 500 + n}.bin`),
    );
    await dialog.getByLabel('Liens').fill(links.join('\n'));
    await expect(dialog).toContainText('500 liens valides');
    await dialog.getByRole('button', { name: 'Télécharger' }).click();
    await expect(page.getByText('500 téléchargements ajoutés.').last()).toBeVisible();
  }
  await expect(page.getByRole('tab', { name: /Tous\s*100\d/ })).toBeVisible({ timeout: 20_000 });

  // Défilement pendant que les tâches progressent : durée de chaque image mesurée par rAF.
  const result = await page.evaluate(async () => {
    const viewport = document.querySelector<HTMLElement>('[role="table"] [tabindex="0"]');
    if (!viewport) throw new Error('liste introuvable');
    const frames: number[] = [];
    let last = performance.now();
    const started = last;
    await new Promise<void>((resolve) => {
      const step = (now: number) => {
        frames.push(now - last);
        last = now;
        viewport.scrollTop =
          (viewport.scrollTop + 120) % (viewport.scrollHeight - viewport.clientHeight);
        if (now - started < 4000) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    frames.shift();
    const sorted = [...frames].sort((a, b) => a - b);
    return {
      frames: frames.length,
      max: Math.round(sorted.at(-1) ?? 0),
      p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
      renderedRows: document.querySelectorAll('[role="table"] [role="row"]').length,
    };
  });
  test.info().annotations.push({ type: 'fluidité', description: JSON.stringify(result) });
  // Virtualisation : seules les lignes visibles existent dans le DOM.
  expect(result.renderedRows).toBeLessThan(60);
  expect(before).toBeGreaterThan(0);
  // §14 : aucune image au-delà de 50 ms.
  expect(result.max).toBeLessThanOrEqual(50);
});
