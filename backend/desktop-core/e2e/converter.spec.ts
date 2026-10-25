// Module Conversion (Phase 5) de bout en bout, avec le vrai FFmpeg.
// Critères de fin : 5 vidéos converties en MP3 en lot, une annulée en cours, une relancée
// après échec.
import type { Job } from '@app/shared';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testMediaPath, testTool, testToolsDir } from '../test/helpers/media';
import { appDir, bridgeInvoke, launchApp } from './helpers/app';
import { expectNoLoggedErrors } from './helpers/log';

let userData: string;
let videos: string;
let app: ElectronApplication;
let page: Page;

test.describe.configure({ mode: 'serial' });

const env = { APP_BINARIES_MANIFEST: join(appDir, 'resources', 'binaries', 'manifest.json') };

const jobs = () => bridgeInvoke<Job[]>(page, 'jobs:list', { module: 'converter' });
const jobOf = async (title: string) => (await jobs()).find((job) => job.title === title);
const statusOf = async (title: string) => (await jobOf(title))?.status;

function streams(path: string): string[] {
  const result = spawnSync(
    testTool('ffmpeg', 'ffprobe'),
    ['-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', path],
    { encoding: 'utf8' },
  );
  return result.stdout.split(/\r?\n/).filter(Boolean);
}

/**
 * Dépôt de fichiers sur la zone : Playwright charge de vrais fichiers du disque dans la page
 * (comme le système), puis un `drop` est envoyé à la zone. Le preload lit leurs chemins.
 */
async function dropFiles(paths: string[]) {
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.id = 'e2e-files';
    input.hidden = true;
    document.body.append(input);
  });
  await page.setInputFiles('#e2e-files', paths);
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#e2e-files');
    const zone = document.querySelector('[data-drop-target="converter"]');
    if (!input?.files || !zone) throw new Error('zone ou fichiers introuvables');
    const data = new DataTransfer();
    for (const file of Array.from(input.files)) data.items.add(file);
    zone.dispatchEvent(
      new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
    );
    input.remove();
  });
}

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'e2e-converter-'));
  videos = join(userData, 'Vidéos');
  mkdirSync(videos);
  mkdirSync(join(userData, 'bin'));
  symlinkSync(join(testToolsDir, 'ffmpeg'), join(userData, 'bin', 'ffmpeg'), 'junction');
  ({ app, page } = await launchApp(userData, env));
  await page.locator('[data-module="converter"]').click();
});

test.afterAll(async () => {
  await app?.close();
  expectNoLoggedErrors(userData);
  unlinkSync(join(userData, 'bin', 'ffmpeg'));
  rmSync(userData, { recursive: true, force: true });
});

test('fichiers non désignés par l’utilisateur refusés, dépôt fabriqué par la page ignoré', async () => {
  const outside = join(videos, 'jamais-deposee.mp4');
  copyFileSync(testMediaPath('av-short.mp4'), outside);
  await expect(bridgeInvoke(page, 'converter:inspect', { paths: [outside] })).rejects.toThrow(
    /PERMISSION/,
  );
  rmSync(outside);
  // Un fichier fabriqué par la page n'a pas de chemin sur le disque : le dépôt est ignoré.
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(['pas une vidéo'], 'fabrique.mp4', { type: 'video/mp4' }));
    document
      .querySelector('[data-drop-target="converter"]')
      ?.dispatchEvent(
        new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
      );
  });
  await page.waitForTimeout(1000);
  await expect(page.getByRole('region', { name: /à convertir/ })).toHaveCount(0);
});

test('critère : 5 vidéos en MP3 en lot, une annulée en cours, une relancée après échec', async () => {
  test.setTimeout(240_000);
  const names = ['v1.mp4', 'v2 longue.mp4', 'v3.mp4', 'v4.mp4', 'v5.mp4'];
  const paths = names.map((name) => {
    const path = join(videos, name);
    copyFileSync(testMediaPath(name.includes('longue') ? 'av-long.mp4' : 'av-short.mp4'), path);
    return path;
  });

  await dropFiles(paths);
  const setup = page.getByRole('region', { name: '5 fichiers à convertir' });
  await expect(setup).toBeVisible({ timeout: 30_000 });
  await expect(setup.locator('[data-file="v2 longue.mp4"]')).toContainText('10 min 00 s');
  await expect(setup.locator('[data-file="v1.mp4"]')).toContainText('640×360');

  await setup.getByRole('tab', { name: 'Audio' }).click();
  await expect(setup.getByRole('radio', { name: /MP3/ })).toBeChecked();
  // Taille estimée avant de convertir.
  await expect(setup.getByRole('radio', { name: /Moyenne/ })).toBeChecked();
  await expect(setup.getByText(/≈ \d+(,\d+)?\s(Mo|Ko) au total/).first()).toBeVisible();

  // v5 déplacée après le dépôt : son échec sera expliqué, puis elle sera relancée.
  const moved = join(userData, 'v5-ailleurs.mp4');
  renameSync(paths[4] as string, moved);
  await setup.getByRole('button', { name: 'Convertir 5 fichiers' }).click();
  await expect(page.getByText('5 conversions ajoutées.')).toBeVisible();
  await expect(setup).toHaveCount(0);

  // Annulation de la longue pendant sa conversion.
  const long = 'v2 longue.mp4 → MP3';
  await expect
    .poll(async () => ((await jobOf(long))?.progress?.ratio ?? 0) > 0.03, { timeout: 60_000 })
    .toBe(true);
  await page.getByRole('button', { name: `Annuler « ${long} »` }).click();
  await expect.poll(() => statusOf(long)).toBe('canceled');
  expect(existsSync(join(videos, 'v2 longue.mp3.part'))).toBe(false);

  // Échec expliqué, puis « Relancer les échecs ».
  await expect.poll(() => statusOf('v5.mp4 → MP3'), { timeout: 60_000 }).toBe('failed');
  await expect(page.getByText('Le fichier d’origine n’existe plus.')).toBeVisible();
  renameSync(moved, paths[4] as string);
  await page.getByRole('button', { name: 'Relancer les échecs (1)' }).click();
  await expect.poll(() => statusOf('v5.mp4 → MP3'), { timeout: 60_000 }).toBe('completed');

  for (const name of ['v1', 'v3', 'v4', 'v5']) {
    await expect.poll(() => statusOf(`${name}.mp4 → MP3`), { timeout: 60_000 }).toBe('completed');
    expect(streams(join(videos, `${name}.mp3`))).toEqual(['mp3']);
  }
  // Historique : les conversions terminées restent dans la liste.
  await expect(page.getByRole('tab', { name: /Terminés\s*4/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Échecs\s*1/ })).toBeVisible();
});

test('« Choisir des fichiers » (sélecteur du système) puis MP4 « Légère » dans un dossier choisi', async () => {
  test.setTimeout(120_000);
  const source = join(videos, 'clip.mp4');
  copyFileSync(testMediaPath('long720.mp4'), source);
  const out = join(userData, 'Sorties');
  mkdirSync(out);
  await app.evaluate(
    ({ dialog }, [file, folder]) => {
      dialog.showOpenDialog = (async (...args: unknown[]) => {
        const options = (args.at(-1) ?? {}) as { properties?: string[] };
        return {
          canceled: false,
          filePaths: [options.properties?.includes('openDirectory') ? folder : file],
        };
      }) as typeof dialog.showOpenDialog;
    },
    [source, out] as const,
  );
  await page.getByRole('button', { name: /Déposez des vidéos/ }).click();
  const setup = page.getByRole('region', { name: '1 fichier à convertir' });
  await expect(setup).toBeVisible({ timeout: 30_000 });
  await expect(setup.getByRole('tab', { name: 'Vidéo' })).toHaveAttribute('aria-selected', 'true');
  await setup.getByRole('radio', { name: /Légère/ }).check();
  await setup.getByRole('checkbox', { name: /à côté de chaque fichier/ }).uncheck();
  await setup.getByRole('button', { name: 'Parcourir…' }).click();
  await expect(setup.getByLabel('Dossier')).toHaveValue(out);
  await setup.getByRole('button', { name: 'Convertir 1 fichier' }).click();
  await expect.poll(() => statusOf('clip.mp4 → MP4'), { timeout: 90_000 }).toBe('completed');
  const job = await jobOf('clip.mp4 → MP4');
  expect(job?.output?.path).toBe(join(out, 'clip.mp4'));
  const probe = spawnSync(
    testTool('ffmpeg', 'ffprobe'),
    ['-v', 'error', '-show_entries', 'stream=height', '-of', 'csv=p=0', join(out, 'clip.mp4')],
    { encoding: 'utf8' },
  );
  expect(probe.stdout.trim()).toBe('480');
});
