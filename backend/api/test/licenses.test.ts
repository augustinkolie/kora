// Serveur de licences de bout en bout : vrai PostgreSQL, vrai Mailpit, faux CinetPay local.
import {
  brand,
  importLicensePublicKey,
  normalizeLicenseKey,
  verifyLicenseToken,
} from '@app/shared';
import type { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  clearMails,
  mailsTo,
  MockCinetPay,
  resetDatabase,
  sql,
  startApi,
  waitForMail,
} from './helpers';

const DEVICE_A = createHash('sha256').update('appareil-a').digest('hex');
const DEVICE_B = createHash('sha256').update('appareil-b').digest('hex');

const SITE = 'http://127.0.0.1:3999';
let cinetpay: MockCinetPay;
let api: { app: INestApplication; url: string; publicKey: string };

const post = async (path: string, body: unknown) => {
  const response = await fetch(`${api.url}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
};

/** Achat complet : commande, paiement accepté, clé reçue par e-mail. */
async function buy(email: string): Promise<string> {
  const checkout = await post('/checkout', { email });
  expect(checkout.status).toBe(200);
  expect(await cinetpay.pay(String(checkout.body.orderId))).toBe(200);
  const mail = await waitForMail(email, (message) => message.subject.includes('PRO'));
  const key = mail?.text.match(new RegExp(`${brand.licenseKeyPrefix}(-[0-9A-Z]{4}){4}`))?.[0];
  if (!key) throw new Error('clé absente de l’e-mail');
  return key;
}

beforeAll(async () => {
  cinetpay = new MockCinetPay();
  api = await startApi(await cinetpay.start(), { SITE_URL: SITE });
});

afterAll(async () => {
  await api.app.close();
  await cinetpay.close();
});

beforeEach(async () => {
  await resetDatabase();
  await clearMails();
});

afterEach(() => {
  cinetpay.checkedAmount = undefined;
});

describe('achat', () => {
  it('achat depuis le site : retour dans la langue choisie, appels du site seul autorisés (CORS)', async () => {
    const fromSite = await post('/checkout', { email: 'site@exemple.org', lang: 'en' });
    expect(cinetpay.payments.get(String(fromSite.body.orderId))?.returnUrl).toBe(
      `${SITE}/en/checkout/done/`,
    );
    const fromApp = await post('/checkout', { email: 'app@exemple.org' });
    expect(cinetpay.payments.get(String(fromApp.body.orderId))?.returnUrl).toBe(
      `${api.url}/checkout/done`,
    );
    expect((await post('/checkout', { email: 'x@exemple.org', lang: 'de' })).status).toBe(400);

    const preflight = (origin: string) =>
      fetch(`${api.url}/checkout`, {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
      });
    expect((await preflight(SITE)).headers.get('access-control-allow-origin')).toBe(SITE);
    expect(
      (await preflight('https://autre.example.org')).headers.get('access-control-allow-origin'),
    ).not.toBe('https://autre.example.org');
  });

  it('commande en GNF → paiement accepté → licence créée → clé envoyée par e-mail', async () => {
    const checkout = await post('/checkout', { email: 'Awa@Exemple.org' });
    expect(checkout.body.paymentUrl).toMatch(/^https:\/\/checkout\.example\.invalid\//);
    const payment = cinetpay.payments.get(String(checkout.body.orderId));
    expect(payment).toMatchObject({ amount: 75_000, currency: 'GNF' });
    expect(payment?.notifyUrl).toBe(`${api.url}/webhooks/payment`);

    expect(await cinetpay.pay(String(checkout.body.orderId))).toBe(200);
    await waitForMail('awa@exemple.org', (mail) => mail.subject.includes('PRO'));
    const mails = await mailsTo('awa@exemple.org');
    expect(mails).toHaveLength(1);
    expect(mails[0]?.text).toContain('Merci pour votre achat');
    const key = normalizeLicenseKey(
      mails[0]?.text.match(new RegExp(`${brand.licenseKeyPrefix}(-[0-9A-Z]{4}){4}`))?.[0] ?? '',
    );
    expect(key).toBeDefined();
    // Clé jamais stockée en clair.
    const [license] = await sql<{ key_hash: string }>('SELECT key_hash FROM licenses');
    expect(license?.key_hash).toBe(
      createHash('sha256')
        .update(key ?? '')
        .digest('hex'),
    );
    expect(JSON.stringify(await sql('SELECT * FROM licenses'))).not.toContain(key);
  });

  it('notification répétée : une seule licence, un seul e-mail', async () => {
    const checkout = await post('/checkout', { email: 'double@exemple.org' });
    const id = String(checkout.body.orderId);
    await cinetpay.pay(id);
    await cinetpay.pay(id);
    expect(await sql('SELECT id FROM licenses')).toHaveLength(1);
    await waitForMail('double@exemple.org', (mail) => mail.subject.includes('PRO'));
    expect(await mailsTo('double@exemple.org')).toHaveLength(1);
  });

  it('notification à la signature fausse : refusée, aucune licence', async () => {
    const checkout = await post('/checkout', { email: 'pirate@exemple.org' });
    expect(await cinetpay.pay(String(checkout.body.orderId), 'ACCEPTED', 'autre-secret')).toBe(401);
    expect(await sql('SELECT id FROM licenses')).toHaveLength(0);
  });

  it('montant payé différent de la commande : aucune licence', async () => {
    const checkout = await post('/checkout', { email: 'fraude@exemple.org' });
    cinetpay.checkedAmount = 100;
    await cinetpay.pay(String(checkout.body.orderId));
    expect(await sql('SELECT id FROM licenses')).toHaveLength(0);
    expect(
      await sql("SELECT action FROM audit_logs WHERE action = 'payment.amount-mismatch'"),
    ).toHaveLength(1);
  });

  it('paiement refusé : commande en échec, aucune licence', async () => {
    const checkout = await post('/checkout', { email: 'refus@exemple.org' });
    await cinetpay.pay(String(checkout.body.orderId), 'REFUSED');
    expect(await sql<{ status: string }>('SELECT status FROM orders')).toEqual([
      { status: 'failed' },
    ]);
    expect(await sql('SELECT id FROM licenses')).toHaveLength(0);
  });
});

describe('activation', () => {
  it('clé → jeton signé vérifiable hors ligne, tolérance de 21 jours', async () => {
    const key = await buy('activ@exemple.org');
    const activated = await post('/licenses/activate', {
      key: key.toLowerCase(),
      device: DEVICE_A,
      appVersion: '0.1.0',
    });
    expect(activated.status).toBe(200);
    const payload = await verifyLicenseToken(
      String(activated.body.token),
      await importLicensePublicKey(api.publicKey),
    );
    expect(payload).toMatchObject({ plan: 'pro', device: DEVICE_A, exp: null });
    expect((payload?.refreshBefore ?? 0) - (payload?.iat ?? 0)).toBe(21 * 86_400_000);
  });

  it('une licence = un appareil ; transfert après désactivation, une fois par 30 jours', async () => {
    const key = await buy('transfert@exemple.org');
    const first = await post('/licenses/activate', { key, device: DEVICE_A, appVersion: '0.1.0' });
    const other = await post('/licenses/activate', { key, device: DEVICE_B, appVersion: '0.1.0' });
    expect(other.status).toBe(409);
    expect(other.body.code).toBe('OTHER_DEVICE');

    expect((await post('/licenses/deactivate', { token: first.body.token })).status).toBe(200);
    const moved = await post('/licenses/activate', { key, device: DEVICE_B, appVersion: '0.1.0' });
    expect(moved.status).toBe(200);
    // Second transfert dans les 30 jours : refusé.
    const again = await post('/licenses/deactivate', { token: moved.body.token });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('TRANSFER_LIMIT');
    // L'ancien appareil ne peut plus revalider.
    expect((await post('/licenses/refresh', { token: first.body.token })).body.code).toBe(
      'INVALID_TOKEN',
    );
  });

  it('revalidation : nouveau jeton ; jeton falsifié refusé', async () => {
    const key = await buy('refresh@exemple.org');
    const { body } = await post('/licenses/activate', {
      key,
      device: DEVICE_A,
      appVersion: '0.1.0',
    });
    const refreshed = await post('/licenses/refresh', { token: body.token });
    expect(refreshed.status).toBe(200);
    const [data = '', signature = ''] = String(body.token).split('.');
    const forged = `${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(data, 'base64url').toString()), device: DEVICE_B })).toString('base64url')}.${signature}`;
    const rejected = await post('/licenses/refresh', { token: forged });
    expect(rejected.status).toBe(401);
  });

  it('clé inconnue ou mal formée : message clair', async () => {
    const unknown = await post('/licenses/activate', {
      key: `${brand.licenseKeyPrefix}-0000-0000-0000-0000`,
      device: DEVICE_A,
      appVersion: '0.1.0',
    });
    expect(unknown).toMatchObject({ status: 404, body: { code: 'INVALID_KEY' } });
    expect(
      (await post('/licenses/activate', { key: 'x', device: DEVICE_A, appVersion: '1' })).body.code,
    ).toBe('VALIDATION');
  });
});

describe('récupération par code à 6 chiffres', () => {
  it('code par e-mail → nouvelle clé (affichée et envoyée), l’ancienne ne marche plus', async () => {
    const oldKey = await buy('oubli@exemple.org');
    const activated = await post('/licenses/activate', {
      key: oldKey,
      device: DEVICE_A,
      appVersion: '0.1.0',
    });
    await clearMails();
    expect((await post('/licenses/recover/request', { email: 'oubli@exemple.org' })).status).toBe(
      200,
    );
    const recovery = await waitForMail('oubli@exemple.org', (mail) =>
      mail.subject.includes('récupération'),
    );
    const code = recovery?.text.match(/\b\d{6}\b/)?.[0];
    expect(code).toMatch(/^\d{6}$/);

    const verified = await post('/licenses/recover/verify', { email: 'oubli@exemple.org', code });
    expect(verified.status).toBe(200);
    const newKey = String(verified.body.key);
    expect(newKey).not.toBe(oldKey);
    expect(
      await waitForMail('oubli@exemple.org', (mail) => mail.text.includes(newKey)),
    ).toBeDefined();
    // Code à usage unique ; ancienne clé refusée ; l'appareil déjà activé le reste.
    expect(
      (await post('/licenses/recover/verify', { email: 'oubli@exemple.org', code })).body.code,
    ).toBe('INVALID_CODE');
    expect(
      (await post('/licenses/activate', { key: oldKey, device: DEVICE_A, appVersion: '0.1.0' }))
        .body.code,
    ).toBe('INVALID_KEY');
    expect((await post('/licenses/refresh', { token: activated.body.token })).status).toBe(200);
  });

  it('adresse inconnue : même réponse, aucun e-mail ; 5 essais au plus', async () => {
    expect(
      (await post('/licenses/recover/request', { email: 'personne@exemple.org' })).status,
    ).toBe(200);
    expect(await mailsTo('personne@exemple.org')).toHaveLength(0);

    await buy('essais@exemple.org');
    await post('/licenses/recover/request', { email: 'essais@exemple.org' });
    // Mailpit renvoie les messages du plus récent au plus ancien : l'e-mail de récupération.
    const recovery = await waitForMail('essais@exemple.org', (mail) =>
      mail.subject.includes('récupération'),
    );
    const code = recovery?.text.match(/\b\d{6}\b/)?.[0] ?? '';
    const wrong = code === '000000' ? '111111' : '000000';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await post('/licenses/recover/verify', { email: 'essais@exemple.org', code: wrong });
    }
    // Le bon code ne marche plus après 5 échecs.
    expect(
      (await post('/licenses/recover/verify', { email: 'essais@exemple.org', code })).body.code,
    ).toBe('INVALID_CODE');
  });
});

describe('supervision et versions', () => {
  it('santé, dernière version publiée par plateforme', async () => {
    expect((await fetch(`${api.url}/health`)).status).toBe(200);
    expect(await (await fetch(`${api.url}/releases/latest`)).json()).toEqual({
      version: null,
      files: [],
    });
    await sql(
      `INSERT INTO releases (id, version, platform, arch, url, size, sha256) VALUES
       ('r1', '1.0.0', 'win32', 'x64', 'https://exemple.invalid/a.exe', 100, $1),
       ('r2', '1.0.0', 'linux', 'x64', 'https://exemple.invalid/a.AppImage', 120, $1)`,
      ['a'.repeat(64)],
    );
    const latest = (await (await fetch(`${api.url}/releases/latest`)).json()) as {
      version: string;
      files: unknown[];
    };
    expect(latest.version).toBe('1.0.0');
    expect(latest.files).toHaveLength(2);
  });
});

describe('limitation de débit', () => {
  it('récupération : 5 demandes par minute au plus', async () => {
    // Serveur dédié : compteurs neufs, limite réelle des routes publiques.
    const own = await startApi(await cinetpay.start(), { RATE_LIMIT: 30 });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const response = await fetch(`${own.url}/licenses/recover/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'debit@exemple.org' }),
      });
      statuses.push(response.status);
    }
    await own.app.close();
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses.at(-1)).toBe(429);
  });
});
