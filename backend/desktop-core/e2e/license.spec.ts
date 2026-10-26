// Licences (Phase 8) de bout en bout : vrai serveur de licences (PostgreSQL et Mailpit sous
// Docker, faux CinetPay). Critères de fin : achat en sandbox → e-mail reçu → clé activée →
// limites levées ; hors ligne 20 jours simulés = PRO, 22 jours = Gratuit sans perte.
import type { LicenseState } from '@app/shared';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { appDir, bridgeInvoke, launchApp } from './helpers/app';
import { expectNoLoggedErrors } from './helpers/log';

const MAILPIT = 'http://127.0.0.1:58025';
/** Port fermé : serveur de licences injoignable (appareil hors ligne). */
const OFFLINE_API = 'http://127.0.0.1:9';
const EMAIL = `e2e-${Date.now()}@exemple.org`;

let server: ChildProcess;
let licenses: { url: string; publicKey: string; control: string };
let userData: string;
let app: ElectronApplication | undefined;
let page: Page;

test.describe.configure({ mode: 'serial' });

const state = () => bridgeInvoke<LicenseState>(page, 'license:state');

async function start(extra: Record<string, string>): Promise<void> {
  ({ app, page } = await launchApp(userData, {
    APP_LICENSE_PUBLIC_KEY: licenses.publicKey,
    ...extra,
  }));
  await page.getByRole('navigation').getByRole('link', { name: 'Licence' }).click();
}

/** Clé reçue par e-mail après le paiement (Mailpit). */
async function keyFromMail(): Promise<string> {
  let key: string | undefined;
  await expect
    .poll(
      async () => {
        const search = (await (
          await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${EMAIL}"`)}`)
        ).json()) as { messages: { ID: string; Subject: string }[] };
        const message = search.messages.find((item) => item.Subject.includes('PRO'));
        if (!message) return undefined;
        const full = (await (await fetch(`${MAILPIT}/api/v1/message/${message.ID}`)).json()) as {
          Text: string;
        };
        key = /\b[A-Z0-9]+(-[0-9A-Z]{4}){4}\b/.exec(full.Text)?.[0];
        return key;
      },
      { timeout: 15_000 },
    )
    .toBeDefined();
  return key ?? '';
}

test.beforeAll(async () => {
  // Serveur de licences de test : une ligne JSON sur sa sortie quand il est prêt.
  server = spawn(
    process.execPath,
    [join(appDir, '..', '..', 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/e2e-server.ts'],
    { cwd: join(appDir, '..', 'api'), stdio: ['pipe', 'pipe', 'inherit'] },
  );
  const lines = createInterface({ input: server.stdout! });
  licenses = await new Promise((resolve, reject) => {
    server.once('exit', (code) => reject(new Error(`serveur de licences arrêté (${code})`)));
    lines.once('line', (line) => resolve(JSON.parse(line) as typeof licenses));
  });
  userData = mkdtempSync(join(tmpdir(), 'e2e-license-'));
});

test.afterAll(async () => {
  await app?.close();
  server?.stdin?.end();
  expectNoLoggedErrors(userData);
  rmSync(userData, { recursive: true, force: true });
});

test('achat en sandbox → e-mail reçu → clé activée → limites levées', async () => {
  test.setTimeout(120_000);
  await start({ APP_API_URL: licenses.url });
  // Navigateur du système remplacé : l'adresse de paiement est relevée au lieu d'être ouverte.
  await app!.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as { opened?: string[] }).opened = opened;
    shell.openExternal = (url: string) => {
      opened.push(url);
      return Promise.resolve();
    };
  });

  const current = page.getByRole('region', { name: 'Votre offre' });
  await expect(current.getByText('Gratuit', { exact: true })).toBeVisible();
  await expect(current.getByText('0 sur 15 ce mois-ci')).toBeVisible();
  expect(await state()).toMatchObject({ plan: 'free', conversionsLimit: 15 });

  const buy = page.getByRole('region', { name: /^Passer à PRO/ });
  await buy.getByLabel('Adresse e-mail').fill(EMAIL);
  await buy.getByRole('button', { name: /^Acheter — 75\s000 GNF$/ }).click();
  await expect(page.getByText('Page de paiement ouverte dans le navigateur')).toBeVisible();
  const paymentUrl = await app!.evaluate(
    () => (globalThis as { opened?: string[] }).opened?.at(-1) ?? '',
  );
  const orderId = new URL(paymentUrl).pathname.split('/').at(-1) ?? '';
  expect(orderId).not.toBe('');

  // Le client paie sur la page CinetPay : notification signée → licence → e-mail.
  expect((await fetch(`${licenses.control}/pay/${orderId}`, { method: 'POST' })).status).toBe(200);
  const key = await keyFromMail();

  const activate = page.getByRole('region', { name: 'J’ai une clé de licence' });
  await activate.getByLabel('Clé de licence').fill(key);
  await activate.getByRole('button', { name: 'Activer' }).click();
  await expect(page.getByText('PRO activé sur cet appareil')).toBeVisible();
  await expect(current.getByText('PRO', { exact: true })).toBeVisible();
  await expect(buy).toHaveCount(0);
  expect(await state()).toMatchObject({ plan: 'pro', status: 'active', conversionsLimit: null });

  // Limites levées : 32 segments (réservés à PRO) proposés dans l'ajout de liens.
  await page.getByRole('navigation').getByRole('link', { name: 'Téléchargements' }).click();
  await page.getByRole('button', { name: 'Ajouter des liens' }).first().click();
  const segments = page.getByLabel('Segments');
  await segments.selectOption('32');
  await expect(segments).toHaveValue('32');
  await app!.close();
  app = undefined;
  expect(existsSync(join(userData, 'license.bin'))).toBe(true);
});

test('hors ligne : 20 jours simulés = PRO, 22 jours = Gratuit sans perte', async () => {
  test.setTimeout(120_000);
  await start({ APP_API_URL: OFFLINE_API, APP_CLOCK_OFFSET_DAYS: '20' });
  await expect.poll(async () => (await state()).plan).toBe('pro');
  await app!.close();

  await start({ APP_API_URL: OFFLINE_API, APP_CLOCK_OFFSET_DAYS: '22' });
  await expect.poll(async () => (await state()).status).toBe('refresh-overdue');
  expect((await state()).plan).toBe('free');
  await expect(page.getByText(/n’a pas pu être vérifiée depuis plus de 21 jours/)).toBeVisible();
  await app!.close();

  // Sans perte : la licence est toujours là, PRO revient dès qu'elle est de nouveau valide.
  await start({ APP_API_URL: OFFLINE_API });
  await expect.poll(async () => (await state()).plan).toBe('pro');
});
