// Serveur de licences pour les tests de bout en bout de l'application (Phase 8) : vraie API,
// vraie base PostgreSQL et vrai SMTP (Mailpit, Docker), faux CinetPay. Affiche une ligne JSON
// `{ url, publicKey, control }` puis tourne jusqu'à sa fermeture. `POST <control>/pay/<commande>`
// simule le paiement accepté du client sur la page CinetPay.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import setup from '../test/global-setup';
import { clearMails, MockCinetPay, resetDatabase, startApi } from '../test/helpers';

setup();
await resetDatabase();
await clearMails();
const cinetpay = new MockCinetPay();
const api = await startApi(await cinetpay.start());

const control = createServer((req, res) => {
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
