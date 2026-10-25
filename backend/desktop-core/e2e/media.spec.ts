// Module Médias (Phase 4) de bout en bout : vrais yt-dlp, FFmpeg et aria2, serveur local
// (vidéo DASH avec son séparé, flux RSS de 10 épisodes).
// Critères de fin : un lien vidéo est analysé, l'utilisateur choisit 720p, le fichier est
// téléchargé et fusionné ; une playlist de 10 éléments crée 10 tâches.
import type { Job } from '@app/shared';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startMediaServer, testTool, testToolsDir } from '../test/helpers/media';
import type { TestServer } from '../test/helpers/server';
import { appDir, bridgeInvoke, launchApp } from './helpers/app';
import { expectNoLoggedErrors } from './helpers/log';

let server: TestServer;
let userData: string;
let downloadDir: string;
let app: ElectronApplication;
let page: Page;

// Les tests s'enchaînent sur la même application (même dossier de données).
test.describe.configure({ mode: 'serial' });

const TOOLS = ['yt-dlp', 'ffmpeg'] as const;
// Manifeste embarqué (mêmes versions que `.cache/tools`) : aucune consultation du manifeste
// distant, donc aucune mise à jour pendant le test.
const env: Record<string, string> = {
  APP_BINARIES_MANIFEST: join(appDir, 'resources', 'binaries', 'manifest.json'),
};

const rows = (title: string) =>
  page.getByRole('row').filter({ has: page.locator(`[data-download="${title}"]`) });
const statusOf = (target: Locator) =>
  target.locator('[data-job-status]').getAttribute('data-job-status');

async function start() {
  ({ app, page } = await launchApp(userData, env));
  await page.locator('[data-module="media"]').click();
}

async function analyze(path: string, button: 'Analyser' | 'Audio seulement' = 'Analyser') {
  await page.getByLabel('Lien de la vidéo ou de la playlist').fill(server.url(path));
  await page.getByRole('button', { name: button }).click();
}

function streams(path: string): string[] {
  const result = spawnSync(
    testTool('ffmpeg', 'ffprobe'),
    ['-v', 'error', '-show_entries', 'stream=codec_type,height', '-of', 'csv=p=0', path],
    { encoding: 'utf8' },
  );
  return result.stdout.split(/\r?\n/).filter(Boolean).sort();
}

test.beforeAll(async () => {
  server = await startMediaServer({ chunkSize: 64 * 1024, chunkDelayMs: 5 });
  userData = mkdtempSync(join(tmpdir(), 'e2e-media-'));
  downloadDir = join(userData, 'Vidéos');
  mkdirSync(downloadDir, { recursive: true });
  // Profils de navigateurs factices : seul un dossier Firefox vide existe, aucune vraie
  // session de l'ordinateur n'est jamais lue par le test.
  const profiles = join(userData, 'profils');
  mkdirSync(join(profiles, 'Roaming', 'Mozilla', 'Firefox', 'Profiles'), { recursive: true });
  mkdirSync(join(profiles, 'Local'), { recursive: true });
  env.APPDATA = join(profiles, 'Roaming');
  env.LOCALAPPDATA = join(profiles, 'Local');
  env.XDG_CONFIG_HOME = join(profiles, 'config');
  env.HOME = profiles;
  // yt-dlp et FFmpeg déjà installés : dossiers `bin/<nom>` reliés aux outils de test.
  mkdirSync(join(userData, 'bin'), { recursive: true });
  for (const name of TOOLS) {
    symlinkSync(join(testToolsDir, name), join(userData, 'bin', name), 'junction');
  }
  await start();
  await bridgeInvoke(page, 'settings:set', { downloadDir });
});

test.afterAll(async () => {
  await app?.close();
  await server?.close();
  expectNoLoggedErrors(userData);
  // Liens retirés d'abord : les outils de `.cache/tools` ne sont jamais effacés.
  for (const name of TOOLS) unlinkSync(join(userData, 'bin', name));
  rmSync(userData, { recursive: true, force: true });
});

test('message sur les droits d’auteur à la première ouverture', async () => {
  const notice = page.getByRole('dialog', { name: 'Avant de télécharger' });
  await expect(notice).toContainText('respect des droits d’auteur');
  await notice.getByRole('button', { name: 'J’ai compris' }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Aucun média' })).toBeVisible();
});

test('analyse d’une vidéo, choix 720p : téléchargée puis fusionnée en MP4', async () => {
  test.setTimeout(120_000);
  await analyze('/clip.mpd');
  const dialog = page.getByRole('dialog', { name: 'clip' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole('tab', { name: 'Vidéo' })).toHaveAttribute('aria-selected', 'true');
  // Chaque qualité affiche sa taille (vidéo + audio), 720p choisi par défaut.
  const hd = dialog.getByRole('radio', { name: /720p/ });
  await expect(hd).toBeChecked();
  await expect(dialog.getByText(/720p/).locator('..')).toContainText(/MP4 · ≈ \d+(,\d+)?\sKo/);
  await expect(dialog.getByText(/360p/).locator('..')).toContainText(/≈ \d+(,\d+)?\sKo/);
  await dialog.getByRole('tab', { name: 'Audio' }).click();
  await expect(dialog.getByRole('radio', { name: /MP3/ })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: /M4A/ })).toBeVisible();
  await dialog.getByRole('tab', { name: 'Vidéo' }).click();
  await hd.check();
  await expect(dialog.getByLabel('Dossier')).toHaveValue(downloadDir);
  await dialog.getByRole('button', { name: 'Télécharger' }).click();
  await expect(page.getByText('Téléchargement ajouté.')).toBeVisible();

  const row = rows('clip');
  await expect.poll(() => statusOf(row), { timeout: 60_000 }).toBe('completed');
  const file = join(downloadDir, 'clip [clip].mp4');
  expect(existsSync(file)).toBe(true);
  // Une piste vidéo 720p et une piste audio : la fusion a bien eu lieu.
  expect(streams(file)).toEqual(['audio', 'video,720']);
});

test('playlist de 10 éléments : 10 tâches créées et téléchargées', async () => {
  test.setTimeout(180_000);
  await analyze('/podcast.rss');
  const dialog = page.getByRole('dialog', { name: 'Podcast de test' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(dialog).toContainText('Playlist · 10 éléments');
  const items = dialog.getByRole('list').getByRole('checkbox');
  await expect(items).toHaveCount(10);
  for (const item of await items.all()) await expect(item).toBeChecked();
  await dialog.getByRole('tab', { name: 'Audio' }).click();
  await dialog.getByRole('radio', { name: /M4A/ }).check();
  await dialog.getByRole('button', { name: 'Télécharger 10 éléments' }).click();
  await expect(page.getByText('10 téléchargements ajoutés.')).toBeVisible();

  await expect(page.getByRole('tab', { name: /Tous\s*11/ })).toBeVisible();
  // Une tâche par élément, dans l'ordre de la playlist (liste virtualisée : vérifié dans la file).
  const jobs = await bridgeInvoke<{ title: string }[]>(page, 'jobs:list', { module: 'media' });
  expect(jobs.map((job) => job.title)).toEqual([
    'clip',
    ...Array.from({ length: 10 }, (_, index) => `Épisode ${index + 1}`),
  ]);
  await expect(page.getByRole('tab', { name: /Terminés\s*11/ })).toBeVisible({ timeout: 150_000 });
});

test('« Audio seulement » : boîte ouverte sur l’onglet Audio, MP3 obtenu', async () => {
  test.setTimeout(120_000);
  await analyze('/long.mpd', 'Audio seulement');
  const dialog = page.getByRole('dialog', { name: 'long' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole('tab', { name: 'Audio' })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByRole('radio', { name: /MP3/ })).toBeChecked();
  await dialog.getByRole('button', { name: 'Télécharger' }).click();
  // Ajoutée en bas d'une liste virtualisée (peut-être hors écran) : état lu dans la file.
  await expect
    .poll(
      async () =>
        (await bridgeInvoke<Job[]>(page, 'jobs:list', { module: 'media' })).find(
          (job) => job.title === 'long',
        )?.status,
      { timeout: 60_000 },
    )
    .toBe('completed');
  expect(streams(join(downloadDir, 'long [long].mp3'))).toEqual(['audio']);
});

test('lien introuvable : message clair sous le champ, aucune tâche créée', async () => {
  const count = async () =>
    (await bridgeInvoke<Job[]>(page, 'jobs:list', { module: 'media' })).length;
  const before = await count();
  await analyze('/absent.mpd');
  const field = page.getByLabel('Lien de la vidéo ou de la playlist');
  // L'erreur reste affichée sous le champ (pas une notification éphémère) et lui est associée.
  await expect(field).toHaveAccessibleDescription(
    'Cette vidéo est introuvable ou n’est plus disponible.',
    { timeout: 30_000 },
  );
  expect(await count()).toBe(before);
  // Elle disparaît dès que le lien est modifié.
  await field.fill(server.url('/clip.mpd'));
  await expect(page.getByText('Cette vidéo est introuvable')).toHaveCount(0);
  await field.fill('');
});

test('session de navigateur illisible : message clair, puis désactivation et nouvel essai automatique', async () => {
  await bridgeInvoke(page, 'settings:set', { mediaCookiesBrowser: 'firefox' });
  await analyze('/clip.mpd');
  const field = page.getByLabel('Lien de la vidéo ou de la playlist');
  await expect(field).toHaveAccessibleDescription(
    /La session de Firefox n’a pas pu être utilisée/,
    {
      timeout: 30_000,
    },
  );
  await page.getByRole('button', { name: 'Changer de navigateur…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Utiliser la session de votre navigateur' });
  // Seul le navigateur « installé » (dossier de profil présent) est proposé.
  await expect(dialog.getByRole('radio')).toHaveCount(1);
  await expect(dialog.getByRole('radio', { name: 'Firefox' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Ne plus utiliser de session' }).click();
  await expect(dialog).toHaveCount(0);
  const settings = await bridgeInvoke<{ mediaCookiesBrowser: string | null }>(page, 'settings:get');
  expect(settings.mediaCookiesBrowser).toBeNull();
  // Analyse relancée automatiquement, sans session : la boîte de choix s'ouvre.
  const choice = page.getByRole('dialog', { name: 'clip' });
  await expect(choice).toBeVisible({ timeout: 30_000 });
  await choice.getByRole('button', { name: 'Annuler' }).click();
});

test('téléchargement bloqué par la session : bandeau, puis relance après le changement', async () => {
  test.setTimeout(120_000);
  await bridgeInvoke(page, 'settings:set', { mediaCookiesBrowser: 'firefox' });
  // Ajout direct (sans analyse préalable) : l'échec se produit au téléchargement.
  await bridgeInvoke(page, 'media:add', {
    items: [{ url: server.url('/clip.mpd'), title: 'bloqué' }],
    dir: downloadDir,
    choice: { kind: 'audio', format: 'm4a' },
  });
  const banner = page.getByRole('status').filter({ hasText: 'le site exige une session' });
  await expect(banner).toContainText('1 téléchargement bloqué', { timeout: 60_000 });
  await banner.getByRole('button', { name: 'Changer de navigateur…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Utiliser la session de votre navigateur' });
  await dialog.getByRole('button', { name: 'Ne plus utiliser de session' }).click();
  // Relancée automatiquement, sans session : terminée.
  await expect
    .poll(
      async () =>
        (await bridgeInvoke<Job[]>(page, 'jobs:list', { module: 'media' })).find(
          (job) => job.title === 'bloqué',
        )?.status,
      { timeout: 60_000 },
    )
    .toBe('completed');
  await expect(banner).toHaveCount(0);
});

test('Réglages : session de navigateur proposée pour les navigateurs installés', async () => {
  await page.locator('[data-module="settings"]').click();
  const select = page.getByLabel('Session de navigateur');
  await expect(select).toHaveValue('none');
  await expect(select.locator('option')).toHaveText(['Aucune', 'Firefox']);
  await page.locator('[data-module="media"]').click();
});

test('relance : le message sur les droits d’auteur ne revient pas', async () => {
  await app.close();
  await start();
  await expect(page.getByRole('heading', { name: 'Médias' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Avant de télécharger' })).toHaveCount(0);
  await expect(rows('clip')).toHaveCount(1);
});
