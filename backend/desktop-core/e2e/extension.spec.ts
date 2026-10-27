// Extension navigateur (Phase 10) de bout en bout : application réelle (yt-dlp, FFmpeg) et
// Chromium avec l'extension construite (`pnpm build:extension`), page vidéo servie en local.
// Critère de fin : depuis une page vidéo, un clic ouvre la boîte de choix de qualité dans l'app.
import { brand, type ExtensionState } from '@app/shared';
import {
  chromium,
  expect,
  test,
  type BrowserContext,
  type ElectronApplication,
  type Page,
  type Worker,
} from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startMediaServer, testMediaPath, testToolsDir } from '../test/helpers/media';
import { startTestServer, type TestServer } from '../test/helpers/server';
import { appDir, bridgeInvoke, launchApp } from './helpers/app';
import { expectNoLoggedErrors } from './helpers/log';

/** API d'extension utilisée par le test (évaluée dans le service d'arrière-plan ou le popup). */
declare const chrome: {
  storage: {
    local: {
      get: (key: string) => Promise<Record<string, unknown>>;
      set: (items: Record<string, unknown>) => Promise<void>;
    };
  };
  tabs: { query: (query: { url: string }) => Promise<{ id?: number }[]> };
  scripting: { getRegisteredContentScripts: () => Promise<{ id: string }[]> };
};

const extensionDist = join(appDir, '..', '..', 'frontend', 'browser-extension', 'dist');
const extensionDir = join(extensionDist, 'chromium');
// Port propre au test : une application installée sur le port normal n'est pas touchée.
const PORT = 47_900 + Math.floor(Math.random() * 90);
const name = brand.productName;

let server: TestServer;
let userData: string;
let app: ElectronApplication;
let page: Page;
let browser: BrowserContext;
let worker: Worker;
let extensionId: string;

test.describe.configure({ mode: 'serial' });

/** Popup de l'extension ouvert dans un onglet, agissant sur l'onglet `tabId` s'il est donné. */
async function openPopup(tabId?: number): Promise<Page> {
  const popup = await browser.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html${tabId ? `?tab=${tabId}` : ''}`);
  return popup;
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  server = await startMediaServer();
  userData = mkdtempSync(join(tmpdir(), 'e2e-extension-'));
  // yt-dlp et FFmpeg déjà installés (outils de test), manifeste embarqué : aucune mise à jour.
  mkdirSync(join(userData, 'bin'), { recursive: true });
  for (const tool of ['yt-dlp', 'ffmpeg']) {
    symlinkSync(join(testToolsDir, tool), join(userData, 'bin', tool), 'junction');
  }
  ({ app, page } = await launchApp(userData, {
    APP_BINARIES_MANIFEST: join(appDir, 'resources', 'binaries', 'manifest.json'),
    APP_EXTENSION_PORT: String(PORT),
  }));
  // Message sur les droits d'auteur déjà lu (vérifié par le test du module Médias).
  await bridgeInvoke(page, 'settings:set', {
    mediaNoticeSeen: true,
    downloadDir: join(userData, 'Vidéos'),
  });

  browser = await chromium.launchPersistentContext(join(userData, 'chromium'), {
    channel: 'chromium',
    args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
  });
  worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent('serviceworker'));
  extensionId = new URL(worker.url()).host;
  await worker.evaluate((port) => chrome.storage.local.set({ port }), PORT);
});

test.afterAll(async () => {
  await browser?.close();
  await app?.close();
  await server?.close();
  expectNoLoggedErrors(userData);
  rmSync(userData, { recursive: true, force: true });
});

test('association : mauvais code refusé, bon code accepté une seule fois ; l’app voit l’extension', async () => {
  const state = await bridgeInvoke<ExtensionState>(page, 'extension:state');
  expect(state).toMatchObject({ port: PORT, running: true, lastSeenAt: null });

  const popup = await openPopup();
  await expect(
    popup.getByRole('heading', { name: `Associer l’extension à ${name}` }),
  ).toBeVisible();
  const code = popup.getByLabel('Code d’association');
  await code.fill('ABCD');
  await popup.getByRole('button', { name: 'Associer' }).click();
  await expect(popup.getByRole('status')).toContainText('n’a pas le bon format');
  await code.fill('ABCD-EFGH-JKMN-PQRS-TVWX');
  await popup.getByRole('button', { name: 'Associer' }).click();
  await expect(popup.getByRole('status')).toContainText('Code refusé');

  // Code copié depuis Réglages → Intégration navigateurs, saisi en minuscules sans tirets.
  await page.locator('[data-module="settings"]').click();
  const shown = (await page.locator('[data-pairing-code]').textContent()) ?? '';
  expect(shown).toBe(state.code);
  await code.fill(shown.replaceAll('-', '').toLowerCase());
  await popup.getByRole('button', { name: 'Associer' }).click();
  await expect(popup.getByText(`Associée à ${name}`)).toBeVisible();
  await expect(page.getByText('Dernier contact de l’extension')).toBeVisible();
  await popup.close();
});

test('page vidéo : « Envoyer cette page » ouvre la boîte de choix de qualité dans l’application', async () => {
  test.setTimeout(120_000);
  const video = await browser.newPage();
  await video.goto(server.url('/regarder.html'));
  const tabId = await worker.evaluate(
    async (url) => (await chrome.tabs.query({ url }))[0]?.id ?? 0,
    server.url('/regarder.html'),
  );

  const popup = await openPopup(tabId);
  await expect(popup.getByText('Clip de démonstration')).toBeVisible();
  await popup.getByRole('button', { name: `Envoyer cette page à ${name}` }).click();
  await expect(popup.getByRole('status')).toHaveText(
    `Envoyé : choisissez la qualité dans ${name}.`,
  );

  // L'application passe au module Médias, analyse la page et propose les qualités.
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 45_000 });
  await expect(dialog.getByRole('radio', { name: /720p/ })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: /360p/ })).toBeVisible();
  await expect(page.getByLabel('Lien de la vidéo ou de la playlist')).toHaveValue(
    server.url('/regarder.html'),
  );
  // Rien n'est téléchargé sans confirmation.
  expect(await bridgeInvoke<unknown[]>(page, 'jobs:list', { module: 'media' })).toEqual([]);
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await popup.close();
  await video.close();
});

test('fichier : le lien est ajouté à la boîte « Ajouter des liens », sans démarrer', async () => {
  const popup = await openPopup();
  // Lien direct vers un fichier (menu contextuel « Envoyer le lien ») : même requête que le popup.
  const sent = await popup.evaluate(
    async ({ port, url }) => {
      const { code } = await chrome.storage.local.get('code');
      const response = await fetch(`http://127.0.0.1:${port}/v1/send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${String(code)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, kind: 'link' }),
      });
      return { status: response.status, body: (await response.json()) as unknown };
    },
    { port: PORT, url: server.url('/v360.mp4') },
  );
  expect(sent).toEqual({ status: 202, body: { target: 'downloads' } });
  const dialog = page.getByRole('dialog', { name: 'Ajouter des liens' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox').first()).toHaveValue(server.url('/v360.mp4'));
  expect(await bridgeInvoke<unknown[]>(page, 'jobs:list', { module: 'downloads' })).toEqual([]);
  await popup.close();
});

test('une page web ne peut pas piloter l’application', async () => {
  const site = await browser.newPage();
  await site.goto(server.url('/regarder.html'));
  const outcome = await site.evaluate(async (port) => {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/v1/send`, {
        method: 'POST',
        body: JSON.stringify({ url: 'https://exemple.org/', kind: 'page' }),
      });
      return `lu ${response.status}`;
    } catch {
      // Réponse illisible pour la page (aucun en-tête CORS) ou requête refusée.
      return 'bloqué';
    }
  }, PORT);
  expect(outcome).toBe('bloqué');
  await site.close();
});

test('bouton sur les vidéos : qualités au clic, téléchargement suivi dans une petite fenêtre', async () => {
  test.setTimeout(180_000);
  const overlayButton = (target: Page) =>
    target.getByRole('button', { name: `Télécharger avec ${name}` });
  // Boîte laissée ouverte par le test précédent (lien de fichier).
  const leftover = page.getByRole('dialog');
  if (await leftover.count())
    await leftover.getByRole('button', { name: 'Fermer' }).first().click();

  // Extension normale : aucun script sur les pages tant que l'utilisateur n'a rien activé.
  const plain = await browser.newPage();
  await plain.goto(server.url('/regarder.html'));
  await plain.locator('video').hover();
  await plain.waitForTimeout(500);
  await expect(overlayButton(plain)).toHaveCount(0);
  expect(await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts())).toEqual([]);
  await plain.close();

  // Construction de test : autorisation « tous les sites » déjà accordée (pas de fenêtre).
  const testDir = join(extensionDist, 'chromium-test');
  const context = await chromium.launchPersistentContext(join(userData, 'chromium-test'), {
    channel: 'chromium',
    args: [`--disable-extensions-except=${testDir}`, `--load-extension=${testDir}`],
  });
  try {
    const testWorker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const code = (await bridgeInvoke<ExtensionState>(page, 'extension:state')).code;
    await testWorker.evaluate(
      ({ port, pairing }) => chrome.storage.local.set({ port, code: pairing }),
      { port: PORT, pairing: code },
    );
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${new URL(testWorker.url()).host}/popup.html`);
    const toggle = popup.getByRole('switch', { name: 'Bouton sur les vidéos' });
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await expect(toggle).toBeChecked();
    await expect
      .poll(() => testWorker.evaluate(() => chrome.scripting.getRegisteredContentScripts()))
      .toEqual([expect.objectContaining({ id: 'video-button' })]);

    const video = await context.newPage();
    await video.goto(server.url('/regarder.html'));
    const player = video.locator('video');
    await player.hover();
    const button = overlayButton(video);
    await expect(button).toBeVisible();
    // Bouton en haut à gauche de la vidéo, loin des commandes du lecteur à droite.
    const [buttonBox, playerBox] = [await button.boundingBox(), await player.boundingBox()];
    expect(buttonBox && playerBox && buttonBox.x - playerBox.x).toBeLessThan(40);

    // Un clic simulé par la page ne fait rien (seuls les clics réels comptent).
    await video.evaluate(() => {
      const shadowHost = [...document.documentElement.children].find((node) => node.shadowRoot);
      shadowHost?.shadowRoot?.querySelector<HTMLButtonElement>('.button')?.click();
    });
    await expect(video.getByRole('menu')).toBeHidden();

    // Vrai clic : qualités de l'application (taille estimée), puis 720p.
    await button.click();
    const quality = video.getByRole('menuitem', { name: /^720p · MP4/ });
    await expect(quality).toBeVisible({ timeout: 45_000 });
    await expect(video.getByRole('menuitem', { name: /^360p · MP4/ })).toBeVisible();
    await expect(video.getByRole('menuitem', { name: /^Son seul · MP3/ })).toBeVisible();
    const progressWindow = app.waitForEvent('window');
    await quality.click();
    await expect(
      video.getByText(`Téléchargement lancé : suivez-le dans la fenêtre de ${name}.`),
    ).toBeVisible();

    // Petite fenêtre de l'application : progression, puis fin et boutons d'ouverture.
    const progress = await progressWindow;
    await expect(progress.getByRole('heading', { name: 'clip' })).toBeVisible();
    for (const label of ['Progression', 'Téléchargé', 'Vitesse', 'Temps restant']) {
      await expect(progress.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(progress.getByText('Terminée')).toBeVisible({ timeout: 90_000 });
    await expect(progress.locator('[data-stat="percent"]')).toHaveText(/100/);
    await expect(progress.getByRole('button', { name: 'Ouvrir le dossier' })).toBeVisible();
    const jobs = await bridgeInvoke<{ title: string; status: string }[]>(page, 'jobs:list', {
      module: 'media',
    });
    expect(jobs).toEqual([expect.objectContaining({ title: 'clip', status: 'completed' })]);
    // Fermer la petite fenêtre ne touche pas au téléchargement (visible dans l'application).
    await progress.getByRole('button', { name: 'Fermer' }).click();
    await expect.poll(() => app.windows().length).toBe(1);

    // « × » : bouton masqué sur cette vidéo.
    await player.hover();
    await expect(button).toBeVisible();
    await video.getByRole('button', { name: 'Masquer sur cette vidéo' }).click();
    await expect(button).toBeHidden();
    await video.mouse.move(5, 5);
    await player.hover();
    await video.waitForTimeout(500);
    await expect(button).toBeHidden();

    // Désactivé : le script n'est plus enregistré.
    await toggle.uncheck();
    await expect
      .poll(() => testWorker.evaluate(() => chrome.scripting.getRegisteredContentScripts()))
      .toEqual([]);
  } finally {
    await context.close();
  }
});

test('bouton dans un lecteur intégré (iframe d’un autre site) : Referer transmis, téléchargements réussis', async () => {
  test.setTimeout(240_000);
  // Lecteurs d'un autre site, intégrés dans un article. Comme les vrais lecteurs : la page du
  // lecteur exige l'article en Referer, ses vidéos exigent le lecteur. Refus (403) sinon.
  let articleOrigin = '';
  const refused: string[] = [];
  const blobPlayer =
    '<!doctype html><html><head><title>Lecteur</title></head><body style="margin:0">' +
    '<video id="v" controls width="640" height="360"><source src="/v360.mp4" type="video/mp4"></video>' +
    // Flux reconstitué par le lecteur (MSE / blob:), comme YouTube : aucune adresse http.
    "<script>fetch('/v360.mp4').then((r) => r.blob()).then((b) => { const v = document.getElementById('v'); v.src = URL.createObjectURL(b); v.load(); });</script>" +
    '</body></html>';
  const filePlayer =
    '<!doctype html><html><head><title>Lecteur fichier</title></head><body style="margin:0">' +
    '<video controls width="640" height="360" src="/fichier.mp4"></video></body></html>';
  const media = readFileSync(testMediaPath('v360.mp4'));
  const players = await startTestServer({
    files: {
      '/embed/blob': Buffer.from(blobPlayer),
      '/embed/file': Buffer.from(filePlayer),
      '/v360.mp4': media,
      '/fichier.mp4': media,
    },
    contentTypes: {
      '/embed/blob': 'text/html; charset=utf-8',
      '/embed/file': 'text/html; charset=utf-8',
      '/v360.mp4': 'video/mp4',
      '/fichier.mp4': 'video/mp4',
    },
    chunkDelayMs: 0,
    authorize: (path, headers) => {
      const ok = path.startsWith('/embed/')
        ? headers.referer === `${articleOrigin}/`
        : (headers.referer ?? '').startsWith(players.url('/'));
      if (!ok) refused.push(`${path} ${headers.referer ?? '(aucun)'}`);
      return ok;
    },
  });
  const site = await startTestServer({
    files: {
      '/article.html': Buffer.from(
        '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Article</title></head><body><h1>Article</h1>' +
          `<iframe id="flux" width="660" height="380" src="${players.url('/embed/blob')}"></iframe>` +
          `<iframe id="fichier" width="660" height="380" src="${players.url('/embed/file')}"></iframe></body></html>`,
      ),
    },
    contentTypes: { '/article.html': 'text/html; charset=utf-8' },
  });
  articleOrigin = new URL(site.url('/')).origin;

  const testDir = join(extensionDist, 'chromium-test');
  const context = await chromium.launchPersistentContext(join(userData, 'chromium-iframe'), {
    channel: 'chromium',
    args: [`--disable-extensions-except=${testDir}`, `--load-extension=${testDir}`],
  });
  try {
    const testWorker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const code = (await bridgeInvoke<ExtensionState>(page, 'extension:state')).code;
    await testWorker.evaluate(
      ({ port, pairing }) => chrome.storage.local.set({ port, code: pairing }),
      { port: PORT, pairing: code },
    );
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${new URL(testWorker.url()).host}/popup.html`);
    await popup.getByRole('switch', { name: 'Bouton sur les vidéos' }).check();
    await expect
      .poll(() => testWorker.evaluate(() => chrome.scripting.getRegisteredContentScripts()))
      .toEqual([expect.objectContaining({ id: 'video-button' })]);
    await popup.close();

    const article = await context.newPage();
    await article.goto(site.url('/article.html'));

    /** Clic sur le bouton de la vidéo d'un cadre, premier choix, fenêtre de progression suivie. */
    const downloadFrom = async (frameId: string, choice: RegExp) => {
      const frame = article.frameLocator(`#${frameId}`);
      const video = frame.locator('video');
      if (frameId === 'flux') {
        await expect
          .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentSrc))
          .toMatch(/^blob:/);
      }
      await video.hover();
      const button = frame.getByRole('button', { name: `Télécharger avec ${name}` });
      await expect(button).toBeVisible();
      await button.click();
      const item = frame.getByRole('menuitem', { name: choice }).first();
      await expect(item).toBeVisible({ timeout: 60_000 });
      const progressWindow = app.waitForEvent('window');
      await item.click();
      const progress = await progressWindow;
      await expect(progress.getByText('Terminée')).toBeVisible({ timeout: 90_000 });
      await progress.getByRole('button', { name: 'Fermer' }).click();
      await expect.poll(() => app.windows().length).toBe(1);
    };

    // Flux blob: dans le cadre : adresse du lecteur + l'article en Referer (Médias).
    await downloadFrom('flux', /MP4/);
    // Fichier direct dans le cadre : le lecteur en Referer (Téléchargements, aria2).
    await downloadFrom('fichier', /^Télécharger le fichier/);

    const jobs = await bridgeInvoke<
      { module: string; status: string; input: { url: string; referer?: string } }[]
    >(page, 'jobs:list', {});
    expect(jobs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          module: 'media',
          status: 'completed',
          input: expect.objectContaining({
            url: players.url('/embed/blob'),
            referer: `${articleOrigin}/`,
          }),
        }),
        expect.objectContaining({
          module: 'downloads',
          status: 'completed',
          input: expect.objectContaining({
            url: players.url('/fichier.mp4'),
            referer: players.url('/embed/file'),
          }),
        }),
      ]),
    );
    // Aucune requête de l'application refusée (seules celles du navigateur passent sinon).
    expect(refused).toEqual([]);
  } finally {
    await context.close();
    await players.close();
    await site.close();
  }
});
