import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Config } from '../config';
import { ApiException } from '../errors';
import type { PaymentProvider, PaymentRequest, PaymentStatus } from './payment-provider';

/**
 * Champs de la notification CinetPay, dans l'ordre de concaténation du jeton `x-token`
 * (HMAC-SHA256 avec la clé secrète du compte marchand).
 */
export const CINETPAY_TOKEN_FIELDS = [
  'cpm_site_id',
  'cpm_trans_id',
  'cpm_trans_date',
  'cpm_amount',
  'cpm_currency',
  'signature',
  'payment_method',
  'cel_phone_num',
  'cpm_phone_prefixe',
  'cpm_language',
  'cpm_version',
  'cpm_payment_config',
  'cpm_page_action',
  'cpm_custom',
  'cpm_designation',
  'cpm_error_message',
] as const;

/** Jeton `x-token` attendu pour une notification (utilisé aussi par le faux CinetPay des tests). */
export function cinetpayToken(fields: Record<string, unknown>, secretKey: string): string {
  const data = CINETPAY_TOKEN_FIELDS.map((name) => String(fields[name] ?? '')).join('');
  return createHmac('sha256', secretKey).update(data).digest('hex');
}

interface CinetPayResponse {
  code?: string;
  message?: string;
  data?: { payment_url?: string; status?: string; amount?: string | number; currency?: string };
}

/** CinetPay (API « checkout » v2) : Orange Money, MTN, Moov, Wave, cartes. */
export class CinetPayProvider implements PaymentProvider {
  readonly name = 'cinetpay';

  constructor(
    private readonly config: Config,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async createPayment(request: PaymentRequest): Promise<{ paymentUrl: string }> {
    this.assertConfigured();
    const response = await this.post<CinetPayResponse>('/v2/payment', {
      apikey: this.config.CINETPAY_API_KEY,
      site_id: this.config.CINETPAY_SITE_ID,
      transaction_id: request.transactionId,
      amount: request.amount,
      currency: request.currency,
      description: request.description,
      notify_url: request.notifyUrl,
      return_url: request.returnUrl,
      channels: 'ALL',
      customer_email: request.customerEmail,
      lang: 'fr',
    });
    const url = response.data?.payment_url;
    if (response.code !== '201' || !url) {
      throw new ApiException(
        'PAYMENT',
        'Le paiement n’a pas pu être préparé. Réessayez plus tard.',
        502,
      );
    }
    return { paymentUrl: url };
  }

  verifyNotification(headers: Record<string, unknown>, body: unknown): string | undefined {
    if (!this.config.CINETPAY_SECRET_KEY || typeof body !== 'object' || body === null)
      return undefined;
    const fields = body as Record<string, unknown>;
    const received = String(headers['x-token'] ?? '');
    const expected = cinetpayToken(fields, this.config.CINETPAY_SECRET_KEY);
    const valid =
      received.length === expected.length &&
      timingSafeEqual(Buffer.from(received), Buffer.from(expected));
    if (!valid || String(fields.cpm_site_id ?? '') !== this.config.CINETPAY_SITE_ID)
      return undefined;
    const transactionId = fields.cpm_trans_id;
    return typeof transactionId === 'string' && transactionId.length > 0
      ? transactionId
      : undefined;
  }

  async checkPayment(transactionId: string): Promise<PaymentStatus> {
    this.assertConfigured();
    const response = await this.post<CinetPayResponse>('/v2/payment/check', {
      apikey: this.config.CINETPAY_API_KEY,
      site_id: this.config.CINETPAY_SITE_ID,
      transaction_id: transactionId,
    });
    const status = response.data?.status;
    return {
      status:
        response.code === '00' && status === 'ACCEPTED'
          ? 'accepted'
          : status === 'REFUSED' || status === 'CANCELED'
            ? 'refused'
            : 'pending',
      amount: Number(response.data?.amount ?? 0),
      currency: String(response.data?.currency ?? ''),
      raw: response,
    };
  }

  private assertConfigured(): void {
    if (!this.config.CINETPAY_API_KEY || !this.config.CINETPAY_SITE_ID) {
      throw new ApiException('PAYMENT', 'Le paiement n’est pas encore disponible.', 503);
    }
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const response = await this.fetchImpl(new URL(path, this.config.CINETPAY_BASE_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    return (await response.json()) as T;
  }
}
