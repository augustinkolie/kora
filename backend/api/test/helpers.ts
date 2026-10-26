// Outils des tests du serveur de licences : configuration, faux CinetPay, boîte Mailpit, base vide.
import { generateLicenseKeyPair } from '@app/shared';
import type { INestApplication } from '@nestjs/common';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from 'pg';
import { createApp } from '../src/app';
import type { Config } from '../src/config';
import { cinetpayToken } from '../src/payments/cinetpay.provider';
import { TEST_DATABASE_URL } from './global-setup';

const MAILPIT = 'http://127.0.0.1:58025';
export const SECRET = 'secret-de-test';
export const SITE_ID = '105000';

/** Vide toutes les tables entre deux tests. */
export async function resetDatabase(): Promise<void> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  await client.query(
    'TRUNCATE customers, orders, payments, licenses, activations, otp_codes, audit_logs, releases CASCADE',
  );
  await client.end();
}

export async function sql<T>(query: string, values: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  const result = await client.query(query, values);
  await client.end();
  return result.rows as T[];
}

interface MockPayment {
  transactionId: string;
  amount: number;
  currency: string;
  notifyUrl: string;
  returnUrl: string;
  status: 'ACCEPTED' | 'REFUSED' | 'PENDING';
}

/**
 * Faux CinetPay (API « checkout » v2) : création et vérification des paiements, notification
 * signée (`x-token`) envoyée à l'adresse de notification quand le client « paie ».
 */
export class MockCinetPay {
  readonly payments = new Map<string, MockPayment>();
  /** Montant renvoyé par la vérification (pour simuler une fraude), sinon celui de la commande. */
  checkedAmount: number | undefined;
  private server!: Server;

  async start(): Promise<string> {
    this.server = createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        const body = JSON.parse(raw || '{}') as Record<string, string | number>;
        const ok = body.apikey === 'cle-api' && String(body.site_id) === SITE_ID;
        res.setHeader('Content-Type', 'application/json');
        if (!ok)
          return res.end(JSON.stringify({ code: '608', message: 'MINIMUM_REQUIRED_FIELDS' }));
        const id = String(body.transaction_id);
        if (req.url === '/v2/payment') {
          this.payments.set(id, {
            transactionId: id,
            amount: Number(body.amount),
            currency: String(body.currency),
            notifyUrl: String(body.notify_url),
            returnUrl: String(body.return_url),
            status: 'PENDING',
          });
          return res.end(
            JSON.stringify({
              code: '201',
              message: 'CREATED',
              data: {
                payment_token: 'jeton',
                payment_url: `https://checkout.example.invalid/${id}`,
              },
            }),
          );
        }
        const payment = this.payments.get(id);
        return res.end(
          JSON.stringify({
            code: payment?.status === 'ACCEPTED' ? '00' : '627',
            message: payment?.status ?? 'NOT_FOUND',
            data: {
              status: payment?.status ?? 'REFUSED',
              amount: String(this.checkedAmount ?? payment?.amount ?? 0),
              currency: payment?.currency ?? '',
            },
          }),
        );
      });
    });
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  /** Le client paie (ou est refusé) : CinetPay notifie le serveur de licences. */
  async pay(
    transactionId: string,
    status: 'ACCEPTED' | 'REFUSED' = 'ACCEPTED',
    secret = SECRET,
  ): Promise<number> {
    const payment = this.payments.get(transactionId);
    if (!payment) throw new Error('paiement inconnu');
    payment.status = status;
    const fields: Record<string, string> = {
      cpm_site_id: SITE_ID,
      cpm_trans_id: transactionId,
      cpm_trans_date: '2026-10-26 10:00:00',
      cpm_amount: String(payment.amount),
      cpm_currency: payment.currency,
      signature: 'sig',
      payment_method: 'OM',
      cel_phone_num: '620000000',
      cpm_phone_prefixe: '224',
      cpm_language: 'fr',
      cpm_version: 'V4',
      cpm_payment_config: 'SINGLE',
      cpm_page_action: 'PAYMENT',
      cpm_custom: '',
      cpm_designation: 'PRO',
      cpm_error_message: status === 'ACCEPTED' ? 'SUCCES' : 'PAYMENT_FAILED',
    };
    const response = await fetch(payment.notifyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'x-token': cinetpayToken(fields, secret),
      },
      body: new URLSearchParams(fields).toString(),
    });
    return response.status;
  }

  close(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()));
  }
}

/** Messages reçus par Mailpit pour une adresse (texte brut). */
export async function mailsTo(address: string): Promise<{ subject: string; text: string }[]> {
  const list = (await (
    await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`)
  ).json()) as { messages: { ID: string; Subject: string }[] };
  const messages: { subject: string; text: string }[] = [];
  for (const message of list.messages) {
    const full = (await (await fetch(`${MAILPIT}/api/v1/message/${message.ID}`)).json()) as {
      Text: string;
    };
    messages.push({ subject: message.Subject, text: full.Text });
  }
  return messages;
}

/** Attend (10 s au plus) un e-mail précis : Mailpit indexe les messages avec un léger délai. */
export async function waitForMail(
  address: string,
  match: (mail: { subject: string; text: string }) => boolean,
): Promise<{ subject: string; text: string } | undefined> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const mail = (await mailsTo(address)).find(match);
    if (mail) return mail;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return undefined;
}

export async function clearMails(): Promise<void> {
  await fetch(`${MAILPIT}/api/v1/messages`, { method: 'DELETE' });
}

/** Serveur de licences de test, écoutant sur un port libre, avec une paire de clés neuve. */
export async function startApi(
  cinetpayUrl: string,
  overrides: Partial<Config> = {},
): Promise<{ app: INestApplication; url: string; publicKey: string }> {
  const keys = await generateLicenseKeyPair();
  const port = overrides.PORT ?? 34000 + Math.floor(Math.random() * 2000);
  const url = `http://127.0.0.1:${port}`;
  const config: Config = {
    DATABASE_URL: TEST_DATABASE_URL,
    PORT: port,
    PUBLIC_URL: url,
    LICENSE_PRIVATE_KEY: keys.privateKey,
    CINETPAY_BASE_URL: cinetpayUrl,
    CINETPAY_API_KEY: 'cle-api',
    CINETPAY_SITE_ID: SITE_ID,
    CINETPAY_SECRET_KEY: SECRET,
    CHECKOUT_RETURN_URL: `${url}/checkout/done`,
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: 51025,
    MAIL_FROM: 'licences@example.invalid',
    RATE_LIMIT: 1000,
    ...overrides,
  };
  const app = await createApp(config);
  await app.listen(port, '127.0.0.1');
  return { app, url, publicKey: keys.publicKey };
}
