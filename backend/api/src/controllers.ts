import {
  activateRequestSchema,
  brand,
  checkoutRequestSchema,
  recoverRequestSchema,
  recoverVerifySchema,
  tokenRequestSchema,
} from '@app/shared';
import { Body, Controller, Get, Headers, HttpCode, Inject, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { parseBody } from './errors';
import { LicensesService } from './licenses.service';
import { PrismaService } from './prisma.service';

/** Partie de la réponse Express utilisée ici. */
interface TextResponse {
  type(contentType: string): { send(body: string): void };
}

/** Routes publiques du serveur de licences (§10.3). */
@Controller()
export class LicensesController {
  constructor(@Inject(LicensesService) private readonly licenses: LicensesService) {}

  @Post('checkout')
  @HttpCode(200)
  checkout(@Body() body: unknown) {
    const { email, lang } = parseBody(checkoutRequestSchema, body);
    return this.licenses.checkout(email, lang);
  }

  /** Notification du prestataire de paiement (signée). */
  @Post('webhooks/payment')
  @HttpCode(200)
  async paymentWebhook(@Headers() headers: Record<string, unknown>, @Body() body: unknown) {
    await this.licenses.handlePaymentNotification(headers, body);
    return { ok: true };
  }

  @Post('licenses/activate')
  @HttpCode(200)
  async activate(@Body() body: unknown) {
    return { token: await this.licenses.activate(parseBody(activateRequestSchema, body)) };
  }

  @Post('licenses/refresh')
  @HttpCode(200)
  async refresh(@Body() body: unknown) {
    return { token: await this.licenses.refresh(parseBody(tokenRequestSchema, body).token) };
  }

  @Post('licenses/deactivate')
  @HttpCode(200)
  async deactivate(@Body() body: unknown) {
    await this.licenses.deactivate(parseBody(tokenRequestSchema, body).token);
    return { ok: true };
  }

  /** Récupération : limite plus stricte (5 par minute et par adresse IP). */
  @Post('licenses/recover/request')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async recoverRequest(@Body() body: unknown) {
    await this.licenses.requestRecovery(parseBody(recoverRequestSchema, body).email);
    return { ok: true };
  }

  /** 10 par minute : le code lui-même est bloqué après 5 erreurs. */
  @Post('licenses/recover/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async recoverVerify(@Body() body: unknown) {
    const { email, code } = parseBody(recoverVerifySchema, body);
    return { key: await this.licenses.verifyRecovery(email, code) };
  }

  /** Page de retour après le paiement (le site vitrine la remplacera, Phase 9). */
  @Get('checkout/done')
  done(@Res() response: TextResponse) {
    response
      .type('text/plain; charset=utf-8')
      .send(
        `Merci ! Dès que le paiement est confirmé, votre clé ${brand.productName} PRO vous est envoyée par e-mail.`,
      );
  }
}

@Controller()
export class StatusController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  /** Version publiée, tailles et adresses par plateforme (page Télécharger du site). */
  @Get('releases/latest')
  async latest() {
    const newest = await this.db.release.findFirst({ orderBy: { publishedAt: 'desc' } });
    if (!newest) return { version: null, files: [] };
    const files = await this.db.release.findMany({
      where: { version: newest.version },
      orderBy: [{ platform: 'asc' }, { arch: 'asc' }],
    });
    return {
      version: newest.version,
      files: files.map(({ version, platform, arch, url, size, sha256 }) => ({
        version,
        platform,
        arch,
        url,
        size,
        sha256,
      })),
    };
  }

  /** Supervision : la base répond. */
  @Get('health')
  async health() {
    await this.db.$queryRaw`SELECT 1`;
    return { ok: true };
  }
}
