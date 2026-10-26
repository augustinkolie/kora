// Module Découpage (Phase 6) de bout en bout, avec le vrai FFmpeg et le protocole <id>-media://.
// Critères de fin : couper 30 s au milieu d'une vidéo d'1 h en mode rapide en moins de 5 s ;
// forme d'onde fluide sur un MP3 de 10 min.
import { brand, type Job } from '@app/shared';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testMediaPath, testTool, testToolsDir } from '../test/helpers/media';
import { appDir, bridgeInvoke, launchApp } from './helpers/app';
import { measureFrames } from './helpers/frames';
import { expectNoLoggedErrors } from './helpers/log';

let userData: string;
let videos: string;
let app: ElectronApplication;
let page: Page;

test.describe.configure({ mode: 'serial' });

const env = { APP_BINARIES_MANIFEST: join(appDir, 'resources', 'binaries', 'manifest.json') };
const jobs = () => bridgeInvoke<Job[]>(page, 'jobs:list', { module: 'trimmer' });

function duration(path: string): number {
  const result = spawnSync(
    testTool('ffmpeg', 'ffprobe'),
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
    { encoding: 'utf8' },
  );
  return Number(result.stdout.trim());
}

/** Dépôt d'un vrai fichier sur la zone (chemin lu par le preload, comme un glisser-déposer). */
async function dropFile(path: string) {
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.id = 'e2e-file';
    input.hidden = true;
    document.body.append(input);
  });
  await page.setInputFiles('#e2e-file', path);
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#e2e-file');
    const zone = document.querySelector('[data-drop-target="trimmer"]');
    if (!input?.files || !zone) throw new Error('zone ou fichier introuvable');
    const data = new DataTransfer();
    data.items.add(input.files[0] as File);
    zone.dispatchEvent(
      new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
    );
    input.remove();
  });
}

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'e2e-trimmer-'));
  videos = join(userData, 'Vidéos');
  mkdirSync(videos);
  mkdirSync(join(userData, 'bin'));
  symlinkSync(join(testToolsDir, 'ffmpeg'), join(userData, 'bin', 'ffmpeg'), 'junction');
  ({ app, page } = await launchApp(userData, env));
  await page.locator('[data-module="trimmer"]').click();
});

test.afterAll(async () => {
  await app?.close();
  expectNoLoggedErrors(userData);
  unlinkSync(join(userData, 'bin', 'ffmpeg'));
  rmSync(userData, { recursive: true, force: true });
});

test('vidéo d’1 h : lecteur et miniatures servis par le protocole, adresse forgée refusée', async () => {
  test.setTimeout(120_000);
  const hour = join(videos, 'cours.mp4');
  copyFileSync(testMediaPath('hour.mp4'), hour);
  await dropFile(hour);
  const editor = page.getByRole('region', { name: 'cours.mp4' });
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await expect(editor).toContainText('1 h 00 min');

  // Lecteur : métadonnées lues, puis positionnement au milieu (lecture par plages).
  const video = editor.locator('video');
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.duration))
    .toBeGreaterThan(3590);
  const seeked = await video.evaluate(
    (v: HTMLVideoElement) =>
      new Promise<number>((resolve) => {
        v.addEventListener('seeked', () => resolve(v.currentTime), { once: true });
        v.currentTime = 1800;
      }),
  );
  expect(seeked).toBeCloseTo(1800, 0);
  const src = await video.getAttribute('src');
  expect(src).toMatch(new RegExp(`^${brand.mediaScheme}://media/[0-9a-f]{32}$`));
  expect(src).not.toContain('cours');

  // Miniatures : 40 images réellement chargées.
  const thumbs = editor.locator('img');
  await expect(thumbs).toHaveCount(40, { timeout: 60_000 });
  await expect
    .poll(() =>
      thumbs.evaluateAll((images: HTMLImageElement[]) => images.every((i) => i.naturalWidth > 0)),
    )
    .toBe(true);

  // Adresse forgée : jamais servie.
  const forged = await page.evaluate(
    (scheme) =>
      new Promise<string>((resolve) => {
        const image = new Image();
        image.onload = () => resolve('chargée');
        image.onerror = () => resolve('refusée');
        image.src = `${scheme}://media/${'0'.repeat(32)}`;
      }),
    brand.mediaScheme,
  );
  expect(forged).toBe('refusée');
});

test('critère : 30 s au milieu de la vidéo d’1 h en mode rapide, en moins de 5 s', async () => {
  test.setTimeout(60_000);
  const editor = page.getByRole('region', { name: 'cours.mp4' });
  await editor.getByLabel('Début', { exact: true }).fill('30:00');
  await editor.getByLabel('Début', { exact: true }).press('Enter');
  await editor.getByLabel('Fin', { exact: true }).fill('30:30');
  await editor.getByLabel('Fin', { exact: true }).press('Enter');
  await expect(editor.getByRole('status')).toHaveText('Durée de l’extrait : 00:30.00');
  await expect(editor.getByRole('slider', { name: 'Début de l’extrait' })).toHaveAttribute(
    'aria-valuenow',
    '1800',
  );
  await expect(editor.getByRole('radio', { name: /Rapide/ })).toBeChecked();
  await editor.getByRole('button', { name: 'Exporter l’extrait' }).click();
  await expect(page.getByText('Export de l’extrait lancé.')).toBeVisible();

  await expect.poll(async () => (await jobs())[0]?.status, { timeout: 30_000 }).toBe('completed');
  const job = (await jobs())[0] as Job;
  expect((job.finishedAt ?? 0) - (job.startedAt ?? 0)).toBeLessThan(5000);
  expect(job.output?.path).toBe(join(videos, 'cours (extrait 30m00s).mp4'));
  const clip = duration(job.output?.path ?? '');
  expect(clip).toBeGreaterThanOrEqual(29.5);
  expect(clip).toBeLessThan(35.5);
  test.info().annotations.push({
    type: 'découpe rapide',
    description: `${(job.finishedAt ?? 0) - (job.startedAt ?? 0)} ms, extrait de ${clip.toFixed(2)} s`,
  });
});

test('raccourcis : Espace lecture, I début, O fin ; poignées au clavier', async () => {
  const editor = page.getByRole('region', { name: 'cours.mp4' });
  const video = editor.locator('video');
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 120;
  });
  await page.locator('main h1').click();
  await page.keyboard.press('i');
  await expect(editor.getByLabel('Début', { exact: true })).toHaveValue('02:00.00');
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 150.5;
  });
  await page.keyboard.press('o');
  await expect(editor.getByLabel('Fin', { exact: true })).toHaveValue('02:30.50');
  await page.keyboard.press(' ');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
  await page.keyboard.press(' ');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);

  const endHandle = editor.getByRole('slider', { name: 'Fin de l’extrait' });
  await endHandle.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(endHandle).toHaveAttribute('aria-valuenow', '151.6');
});

test('critère : forme d’onde fluide sur un MP3 de 10 min, puis export précis', async () => {
  test.setTimeout(120_000);
  const mp3 = join(videos, 'emission.mp3');
  copyFileSync(testMediaPath('ten-min.mp3'), mp3);
  await page.getByRole('button', { name: 'Changer de fichier' }).click();
  const started = Date.now();
  await dropFile(mp3);
  const editor = page.getByRole('region', { name: 'emission.mp3' });
  await expect(editor).toBeVisible({ timeout: 30_000 });

  // Forme d'onde dessinée : des pixels colorés dans le canvas.
  const canvas = editor.locator('canvas');
  await expect
    .poll(
      () =>
        canvas.evaluate((element: HTMLCanvasElement) => {
          const context = element.getContext('2d');
          if (!context || element.width === 0) return 0;
          const data = context.getImageData(0, 0, element.width, element.height).data;
          let painted = 0;
          for (let index = 3; index < data.length; index += 4)
            if ((data[index] ?? 0) > 0) painted += 1;
          return painted;
        }),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(1000);
  const waveformMs = Date.now() - started;

  // Lecture et glissement de la poignée de début pendant la mesure des images.
  const audio = editor.locator('audio');
  await audio.evaluate((element: HTMLAudioElement) => {
    element.muted = true;
    return element.play();
  });
  const box = await editor.getByRole('group', { name: 'Timeline' }).boundingBox();
  if (!box) throw new Error('timeline invisible');
  const handle = editor.getByRole('slider', { name: 'Début de l’extrait' });
  const handleBox = await handle.boundingBox();
  if (!handleBox) throw new Error('poignée invisible');
  const result = await measureFrames(app, page, 3000, async () => {
    await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
    await page.mouse.down();
    for (let step = 1; step <= 40; step += 1) {
      await page.mouse.move(box.x + (box.width * step) / 100, box.y + box.height / 2);
    }
    await page.mouse.up();
  });
  await audio.evaluate((element: HTMLAudioElement) => element.pause());
  test.info().annotations.push({
    type: 'forme d’onde',
    description: `affichée en ${waveformMs} ms ; ${JSON.stringify(result)}`,
  });
  expect(result.frames).toBeGreaterThan(100);
  expect(result.max).toBeLessThanOrEqual(50);
  expect(Number(await handle.getAttribute('aria-valuenow'))).toBeGreaterThan(200);

  // Export précis de 2 s : MP3 à l'image près.
  await editor.getByLabel('Début', { exact: true }).fill('1:00');
  await editor.getByLabel('Début', { exact: true }).press('Enter');
  await editor.getByLabel('Fin', { exact: true }).fill('1:02');
  await editor.getByLabel('Fin', { exact: true }).press('Enter');
  await editor.getByRole('radio', { name: /Précis/ }).check();
  await editor.getByRole('button', { name: 'Exporter l’extrait' }).click();
  await expect
    .poll(async () => (await jobs()).find((job) => job.title.startsWith('emission.mp3'))?.status, {
      timeout: 60_000,
    })
    .toBe('completed');
  expect(duration(join(videos, 'emission (extrait 01m00s).mp3'))).toBeCloseTo(2, 0);
});
