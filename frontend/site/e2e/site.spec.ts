// Site vitrine (Phase 9) de bout en bout, dans Chromium : vrai serveur de licences (PostgreSQL et
// Mailpit sous Docker, faux CinetPay). Critère de fin : parcours d'achat complet en sandbox.
// Prérequis : `pnpm --filter @app/site build:e2e` (API de test sur le port 34990).
import { expect, test, type Page, type Request } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const SITE = 'http://127.0.0.1:3410';
const MAILPIT = 'http://127.0.0.1:58025';
const EMAIL = `site-${Date.now()}@exemple.org`;
const root = fileURLToPath(new URL('../../..', import.meta.url));

let site: ChildProcess;
let api: ChildProcess;
let control: string;

/** Lance un processus et attend sa première ligne de sortie (« prêt »). */
async function start(
  args: string[],
  cwd: string,
  env: Record<string, string>,
): Promise<{ child: ChildProcess; line: string }> {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const line = await new Promise<string>((resolve, reject) => {
    child.once('exit', (code) => reject(new Error(`${args.join(' ')} arrêté (${code})`)));
    createInterface({ input: child.stdout! }).once('line', resolve);
  });
  return { child, line };
}

/** Dernier e-mail reçu par l'acheteur dont le sujet contient `subject` (Mailpit). */
async function mail(subject: string): Promise<string> {
  let text = '';
  await expect
    .poll(
      async () => {
        const search = (await (
          await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${EMAIL}"`)}`)
        ).json()) as { messages: { ID: string; Subject: string }[] };
        const found = search.messages.find((message) => message.Subject.includes(subject));
        if (!found) return false;
        text = (
          (await (await fetch(`${MAILPIT}/api/v1/message/${found.ID}`)).json()) as { Text: string }
        ).Text;
        return true;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  return text;
}

/** Aucun script du moteur Next.js chargé : seules les pages et les îlots. */
function watchScripts(page: Page): string[] {
  const scripts: string[] = [];
  page.on('request', (request: Request) => {
    if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname);
  });
  return scripts;
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  ({ child: api, line: control } = await start(
    [`${root}node_modules/tsx/dist/cli.mjs`, 'scripts/e2e-server.ts'],
    `${root}backend/api`,
    { E2E_API_PORT: '34990', SITE_URL: SITE, E2E_SEED_RELEASE: '1' },
  ));
  control = (JSON.parse(control) as { control: string }).control;
  ({ child: site } = await start(
    [`${root}frontend/site/scripts/serve.mjs`],
    `${root}frontend/site`,
    {
      PORT: '3410',
    },
  ));
});

test.afterAll(() => {
  site?.kill();
  api?.stdin?.end();
});

test('parcours d’achat complet : tarifs → paiement → retour → clé par e-mail → clé retrouvée', async ({
  page,
}) => {
  const scripts = watchScripts(page);
  // Page de paiement de CinetPay remplacée : l'adresse est relevée, rien ne sort de la machine.
  await page.route('https://checkout.example.invalid/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>CinetPay</title>' }),
  );

  await page.goto('/fr/pricing/');
  await expect(page.getByRole('heading', { level: 1, name: 'Tarifs' })).toBeVisible();
  await page.getByRole('link', { name: 'Acheter PRO' }).click();
  await expect(page).toHaveURL(/\/fr\/checkout\/$/);

  const pay = page.getByRole('button', { name: /^Payer 75\s000 GNF$/ });
  await expect(pay).toBeDisabled();
  await page.getByLabel('Adresse e-mail').fill(EMAIL);
  await expect(pay).toBeDisabled();
  await page.getByText('J’accepte les conditions d’utilisation.').click();
  await expect(pay).toBeEnabled();
  await pay.click();
  await page.waitForURL(/checkout\.example\.invalid/);
  const orderId = new URL(page.url()).pathname.split('/').at(-1) ?? '';

  // Retour prévu après le paiement : la page « merci » du site, en français.
  const payment = (await (await fetch(`${control}/payments/${orderId}`)).json()) as {
    returnUrl: string;
  };
  expect(payment.returnUrl).toBe(`${SITE}/fr/checkout/done/`);
  expect((await fetch(`${control}/pay/${orderId}`, { method: 'POST' })).status).toBe(200);
  await page.goto(payment.returnUrl);
  await expect(page.getByRole('heading', { level: 1, name: 'Merci !' })).toBeVisible();

  const key = /[A-Z0-9]+(-[0-9A-Z]{4}){4}/.exec(await mail('PRO'))?.[0];
  expect(key).toBeDefined();

  // Clé perdue : code à 6 chiffres, nouvelle clé affichée.
  await page.getByRole('link', { name: 'Retrouver ma clé' }).first().click();
  await expect(page).toHaveURL(/\/fr\/recover\/$/);
  await page.getByLabel('Adresse e-mail').fill(EMAIL);
  await page.getByRole('button', { name: 'Recevoir un code' }).click();
  await expect(page.getByText('un code vient d’y être envoyé')).toBeVisible();
  const code = /\b\d{6}\b/.exec(await mail('récupération'))?.[0] ?? '';
  await page.getByLabel('Code reçu par e-mail').fill(code);
  await page.getByRole('button', { name: 'Obtenir ma nouvelle clé' }).click();
  await expect(page.getByRole('heading', { name: 'Votre nouvelle clé' })).toBeVisible();
  const newKey = (await page.locator('code').textContent()) ?? '';
  expect(newKey).toMatch(/^[A-Z0-9]+(-[0-9A-Z]{4}){4}$/);
  expect(newKey).not.toBe(key);

  expect(scripts.filter((path) => path.startsWith('/_next/'))).toEqual([]);
  expect(scripts.some((path) => path.startsWith('/islands/'))).toBe(true);
});

test('Télécharger : version lue sur l’API, fichier conseillé pour ce système, autres fichiers', async ({
  page,
}) => {
  await page.goto('/fr/download/');
  const recommended = page.getByRole('heading', { name: 'Recommandé pour votre ordinateur' });
  await expect(recommended).toBeVisible();
  const system = process.platform === 'win32' ? 'Windows 64 bits' : 'Linux 64 bits';
  const button = page.getByRole('link', { name: `Télécharger pour ${system}` });
  await expect(button).toHaveAttribute('href', /^https:\/\/downloads\.example\.invalid\/0\.1\.0\//);
  await expect(page.getByText(/Version 0\.1\.0/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Autres systèmes' })).toBeVisible();
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(3);
});

test('langue : même page dans l’autre langue ; erreur claire si le serveur ne répond pas', async ({
  page,
}) => {
  await page.goto('/fr/pricing/');
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/pricing\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Pricing' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.goto('/en/checkout/');
  await page.route('http://127.0.0.1:34990/checkout', (route) =>
    route.abort('internetdisconnected'),
  );
  await page.getByLabel('Email address').fill(EMAIL);
  await page.getByText('I accept the terms of use.').click();
  await page.getByRole('button', { name: /^Pay 75,000 GNF$/ }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'The server is not responding. Check your connection and try again.',
  );
  await expect(page.getByRole('button', { name: /^Pay 75,000 GNF$/ })).toBeEnabled();
});
