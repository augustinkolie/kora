import {
  normalizeLicenseKey,
  OFFLINE_TOLERANCE_DAYS,
  proPrice,
  signLicenseToken,
  TRANSFER_COOLDOWN_DAYS,
  verifyLicenseToken,
  type LicensePayload,
} from '@app/shared';
import { brand } from '@app/shared';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { CONFIG, type Config } from './config';
import { ApiException } from './errors';
import { MailService } from './mail.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payments/payment-provider';
import { PrismaService } from './prisma.service';
import {
  newId,
  newLicenseKey,
  newOtpCode,
  sha256,
  SIGNING_KEYS,
  type SigningKeys,
} from './security';

const DAY = 86_400_000;
/** §10.3 : codes à usage unique valables 10 min, 5 essais au plus. */
const OTP_TTL_MS = 10 * 60_000;
const OTP_MAX_ATTEMPTS = 5;

/**
 * Licences (§10) : commande et paiement, création de la licence et envoi de la clé, activation sur
 * un appareil (jeton signé Ed25519), revalidation, transfert (une fois par 30 jours), récupération
 * d'une clé perdue par code à 6 chiffres. Chaque opération est consignée dans `audit_logs`.
 */
@Injectable()
export class LicensesService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
    @Inject(SIGNING_KEYS) private readonly keys: SigningKeys,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async checkout(
    email: string,
    lang?: 'fr' | 'en',
  ): Promise<{ orderId: string; paymentUrl: string }> {
    const customer = await this.db.customer.upsert({
      where: { email: email.toLowerCase() },
      create: { id: newId('cus'), email: email.toLowerCase() },
      update: {},
    });
    const order = await this.db.order.create({
      data: {
        id: newId('ord'),
        customerId: customer.id,
        amount: proPrice.amount,
        currency: proPrice.currency,
        status: 'pending',
      },
    });
    const { paymentUrl } = await this.payments.createPayment({
      transactionId: order.id,
      amount: order.amount,
      currency: order.currency,
      description: `${brand.productName} PRO (licence à vie)`,
      customerEmail: customer.email,
      notifyUrl: new URL('/webhooks/payment', this.config.PUBLIC_URL).href,
      // Achat depuis le site : retour sur sa page « merci », dans la langue de l'acheteur.
      returnUrl:
        lang && this.config.SITE_URL
          ? new URL(`/${lang}/checkout/done/`, this.config.SITE_URL).href
          : this.config.CHECKOUT_RETURN_URL,
    });
    await this.audit('checkout', order.id, { customer: customer.id });
    return { orderId: order.id, paymentUrl };
  }

  /**
   * Notification de paiement : signature vérifiée, statut relu auprès du prestataire, montant
   * comparé à la commande, puis licence créée et clé envoyée. Idempotent : une notification
   * répétée ne crée jamais une seconde licence.
   */
  async handlePaymentNotification(headers: Record<string, unknown>, body: unknown): Promise<void> {
    const transactionId = this.payments.verifyNotification(headers, body);
    if (!transactionId) {
      await this.audit('payment.rejected-signature', null, null);
      throw new ApiException('PAYMENT', 'Notification refusée.', HttpStatus.UNAUTHORIZED);
    }
    const order = await this.db.order.findUnique({
      where: { id: transactionId },
      include: { customer: true, license: true },
    });
    if (!order) throw new ApiException('NOT_FOUND', 'Commande inconnue.', HttpStatus.NOT_FOUND);
    if (order.status === 'paid') return;

    const payment = await this.payments.checkPayment(transactionId);
    await this.db.payment.create({
      data: {
        id: newId('pay'),
        orderId: order.id,
        provider: this.payments.name,
        status: payment.status,
        amount: payment.amount,
        currency: payment.currency,
        raw: JSON.parse(JSON.stringify(payment.raw ?? null)) as object,
      },
    });
    if (payment.status === 'refused') {
      await this.db.order.update({ where: { id: order.id }, data: { status: 'failed' } });
      await this.audit('payment.refused', order.id, null);
      return;
    }
    if (payment.status !== 'accepted') return;
    if (payment.amount !== order.amount || payment.currency !== order.currency) {
      await this.audit('payment.amount-mismatch', order.id, {
        amount: payment.amount,
        currency: payment.currency,
      });
      return;
    }

    const key = newLicenseKey();
    const created = await this.db.$transaction(async (tx) => {
      // Verrou logique : une seule notification fait passer la commande à « payée ».
      const updated = await tx.order.updateMany({
        where: { id: order.id, status: { not: 'paid' } },
        data: { status: 'paid', paidAt: new Date() },
      });
      if (updated.count === 0) return false;
      await tx.license.create({
        data: {
          id: newId('lic'),
          keyHash: sha256(key),
          customerId: order.customerId,
          orderId: order.id,
          plan: 'pro',
        },
      });
      return true;
    });
    if (!created) return;
    await this.audit('license.created', order.id, null);
    await this.mail.sendLicenseKey(order.customer.email, key, 'purchase');
  }

  async activate(input: { key: string; device: string; appVersion: string }): Promise<string> {
    const key = normalizeLicenseKey(input.key);
    const license = key
      ? await this.db.license.findUnique({ where: { keyHash: sha256(key) } })
      : null;
    if (!license) {
      throw new ApiException(
        'INVALID_KEY',
        'Cette clé de licence n’existe pas. Vérifiez-la.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (license.revokedAt) {
      throw new ApiException('REVOKED', 'Cette licence a été désactivée.', HttpStatus.FORBIDDEN);
    }
    const active = await this.db.activation.findFirst({
      where: { licenseId: license.id, deactivatedAt: null },
    });
    if (active && active.device !== input.device) {
      throw new ApiException(
        'OTHER_DEVICE',
        'Cette licence est déjà active sur un autre appareil. Désactivez-la d’abord sur celui-ci.',
        HttpStatus.CONFLICT,
      );
    }
    if (active) {
      await this.db.activation.update({
        where: { id: active.id },
        data: { refreshedAt: new Date(), appVersion: input.appVersion },
      });
    } else {
      await this.db.activation.create({
        data: {
          id: newId('act'),
          licenseId: license.id,
          device: input.device,
          appVersion: input.appVersion,
        },
      });
    }
    await this.audit('license.activated', license.id, { device: input.device });
    return this.issueToken(license.id, input.device);
  }

  /** Revalidation (en ligne) : nouveau jeton, nouvelle échéance de 21 jours. */
  async refresh(token: string): Promise<string> {
    const { payload, activation } = await this.activationOf(token);
    await this.db.activation.update({
      where: { id: activation.id },
      data: { refreshedAt: new Date() },
    });
    return this.issueToken(payload.lid, payload.device);
  }

  /** Libère l'appareil pour un transfert : une fois par période de 30 jours (§10.2). */
  async deactivate(token: string): Promise<void> {
    const { payload, activation } = await this.activationOf(token);
    const since = new Date(Date.now() - TRANSFER_COOLDOWN_DAYS * DAY);
    const recent = await this.db.activation.findFirst({
      where: { licenseId: payload.lid, deactivatedAt: { gte: since } },
    });
    if (recent) {
      throw new ApiException(
        'TRANSFER_LIMIT',
        `La licence a déjà été transférée il y a moins de ${TRANSFER_COOLDOWN_DAYS} jours.`,
        HttpStatus.CONFLICT,
      );
    }
    await this.db.activation.update({
      where: { id: activation.id },
      data: { deactivatedAt: new Date() },
    });
    await this.audit('license.deactivated', payload.lid, { device: payload.device });
  }

  /** Code envoyé seulement si l'adresse a une licence ; la réponse est la même dans tous les cas. */
  async requestRecovery(email: string): Promise<void> {
    const customer = await this.db.customer.findUnique({
      where: { email: email.toLowerCase() },
      include: { licenses: { where: { revokedAt: null } } },
    });
    if (!customer || customer.licenses.length === 0) return;
    const code = newOtpCode();
    await this.db.otpCode.create({
      data: {
        id: newId('otp'),
        customerId: customer.id,
        codeHash: sha256(`${customer.id}:${code}`),
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
      },
    });
    await this.audit('recovery.requested', customer.id, null);
    await this.mail.sendRecoveryCode(customer.email, code);
  }

  /** Bon code : nouvelle clé pour la licence (affichée et envoyée), l'ancienne ne marche plus. */
  async verifyRecovery(email: string, code: string): Promise<string> {
    const invalid = new ApiException(
      'INVALID_CODE',
      'Code incorrect ou expiré.',
      HttpStatus.BAD_REQUEST,
    );
    const customer = await this.db.customer.findUnique({
      where: { email: email.toLowerCase() },
      include: { licenses: { where: { revokedAt: null }, orderBy: { createdAt: 'desc' } } },
    });
    const license = customer?.licenses[0];
    if (!customer || !license) throw invalid;
    const otp = await this.db.otpCode.findFirst({
      where: { customerId: customer.id, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) throw invalid;
    if (otp.codeHash !== sha256(`${customer.id}:${code}`)) {
      await this.db.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      await this.audit('recovery.failed', customer.id, null);
      throw invalid;
    }
    const key = newLicenseKey();
    await this.db.$transaction([
      this.db.otpCode.update({ where: { id: otp.id }, data: { usedAt: new Date() } }),
      this.db.license.update({ where: { id: license.id }, data: { keyHash: sha256(key) } }),
    ]);
    await this.audit('recovery.succeeded', license.id, null);
    await this.mail.sendLicenseKey(customer.email, key, 'recovery');
    return key;
  }

  private async activationOf(token: string) {
    const payload = await verifyLicenseToken(token, this.keys.publicKey);
    const invalid = new ApiException(
      'INVALID_TOKEN',
      'Licence non reconnue. Activez-la à nouveau.',
      HttpStatus.UNAUTHORIZED,
    );
    if (!payload) throw invalid;
    const license = await this.db.license.findUnique({ where: { id: payload.lid } });
    if (!license) throw invalid;
    if (license.revokedAt)
      throw new ApiException('REVOKED', 'Cette licence a été désactivée.', HttpStatus.FORBIDDEN);
    const activation = await this.db.activation.findFirst({
      where: { licenseId: license.id, device: payload.device, deactivatedAt: null },
    });
    if (!activation) throw invalid;
    return { payload, activation };
  }

  private issueToken(licenseId: string, device: string): Promise<string> {
    const now = Date.now();
    const payload: LicensePayload = {
      lid: licenseId,
      plan: 'pro',
      device,
      iat: now,
      exp: null,
      refreshBefore: now + OFFLINE_TOLERANCE_DAYS * DAY,
    };
    return signLicenseToken(payload, this.keys.privateKey);
  }

  private async audit(action: string, subject: string | null, data: object | null): Promise<void> {
    await this.db.auditLog.create({
      data: { id: newId('log'), action, subject, ...(data ? { data } : {}) },
    });
  }
}
