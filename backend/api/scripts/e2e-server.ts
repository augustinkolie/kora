// Serveur de licences pour les tests de bout en bout de l'application (Phase 8) : vraie API,
// vraie base PostgreSQL et vrai SMTP (Mailpit, Docker), faux CinetPay. Affiche une ligne JSON
// `{ url, publicKey, control }` puis tourne jusqu'à sa fermeture. `POST <control>/pay/<commande>`
// simule le paiement accepté du client sur la page CinetPay ; `GET <control>/payments/<commande>`
// renvoie l'adresse de retour transmise à CinetPay. Variables facultatives : `E2E_API_PORT` (port
// fixe), `SITE_URL` (site vitrine autorisé), `E2E_SEED_RELEASE=1` (une version publiée, base de
// test seulement).
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import setup from '../test/global-setup';
import { clearMails, MockCinetPay, resetDatabase, sql, startApi } from '../test/helpers';

setup();
await resetDatabase();
await clearMails();
const cinetpay = new MockCinetPay();
const api = await startApi(await cinetpay.start(), {
  ...(process.env.E2E_API_PORT ? { PORT: Number(process.env.E2E_API_PORT) } : {}),
  ...(process.env.SITE_URL ? { SITE_URL: process.env.SITE_URL } : {}),
});
if (process.env.E2E_SEED_RELEASE === '1') {
  const files = [
    ['win32', 'x64', 96_468_992],
    ['win32', 'arm64', 94_371_840],
    ['linux', 'x64', 101_711_872],
  ] as const;
  for (const [platform, arch, size] of files) {
    await sql(
      'INSERT INTO releases (id, version, platform, arch, url, size, sha256) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [
        `rel_${platform}_${arch}`,
        '0.1.0',
        platform,
        arch,
        `https://downloads.example.invalid/0.1.0/${platform}-${arch}`,
        size,
        'a'.repeat(64),
      ],
    );
  }
}

const control = createServer((req, res) => {
  const payment = /^\/payments\/([\w-]+)$/.exec(req.url ?? '');
  if (req.method === 'GET' && payment?.[1]) {
    const found = cinetpay.payments.get(payment[1]);
    res.statusCode = found ? 200 : 404;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(found ? { returnUrl: found.returnUrl } : {}));
    return;
  }
  const match = /^\/pay\/([\w-]+)$/.exec(req.url ?? '');
  if (req.method !== 'POST' || !match?.[1]) {
    res.statusCode = 404;
    res.end();
    return;
  }
  cinetpay
    .pay(match[1])
    .then((status) => {
      res.statusCode = status;
      res.end();
    })
    .catch(() => {
      res.statusCode = 500;
      res.end();
    });
});
await new Promise<void>((resolve) => control.listen(0, '127.0.0.1', resolve));

process.stdout.write(
  `${JSON.stringify({
    url: api.url,
    publicKey: api.publicKey,
    control: `http://127.0.0.1:${(control.address() as AddressInfo).port}`,
  })}\n`,
);

const stop = () => {
  control.close();
  void Promise.all([api.app.close(), cinetpay.close()]).finally(() => process.exit(0));
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
// Fermé avec le test qui l'a lancé : son entrée standard se ferme.
process.stdin.on('end', stop);
process.stdin.resume();
