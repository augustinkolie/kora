import {
  entitlements,
  importLicensePublicKey,
  licenseStatus,
  normalizeLicenseKey,
  REFRESH_AHEAD_DAYS,
  tokenResponseSchema,
  verifyLicenseToken,
  type Entitlements,
  type LicensePayload,
  type LicenseState,
  type Plan,
} from '@app/shared';
import { existsSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { AppError } from '../errors';
import type { Logger } from '../logger';
import { LicenseApiError, type LicenseClient } from './client';

const DAY = 86_400_000;
/** Revalidation tentée au plus toutes les 6 h (si l'échéance approche). */
const REFRESH_CHECK_MS = 6 * 60 * 60 * 1000;

/** Chiffrement du jeton au repos (`safeStorage` d'Electron ; injectable pour les tests). */
export interface TokenCipher {
  encrypt(text: string): Buffer;
  decrypt(data: Buffer): string;
}

export interface LicenseServiceOptions {
  client: LicenseClient;
  /** Clé publique Ed25519 (SPKI en base64) embarquée dans l'application. */
  publicKey: string;
  /** Empreinte de l'appareil, calculée en arrière-plan au démarrage. */
  device: Promise<string>;
  appVersion: string;
  /** `userData/license.bin` : jeton chiffré. */
  file: string;
  cipher: TokenCipher;
  /** Conversions et découpes du mois (compteur des droits Gratuit). */
  monthlyUsage: () => number;
  onChange: (state: LicenseState) => void;
  logger?: Logger;
  now?: () => number;
}

/**
 * Licence de cet appareil (§10.4) : jeton signé vérifié hors ligne au démarrage, revalidation en
 * arrière-plan quand l'échéance approche (7 jours), tolérance hors ligne de 21 jours : au-delà,
 * retour au Gratuit sans perte (le jeton est gardé, la prochaine revalidation rétablit PRO).
 */
export class LicenseService {
  private token: string | undefined;
  private payload: LicensePayload | undefined;
  private timer: NodeJS.Timeout | undefined;
  private device: string | undefined;

  constructor(private readonly options: LicenseServiceOptions) {}

  async start(): Promise<void> {
    this.device = await this.options.device;
    await this.load();
    void this.refreshIfDue();
    this.timer = setInterval(() => void this.refreshIfDue(), REFRESH_CHECK_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Client du serveur de licences (commande PRO). */
  client(): LicenseClient {
    return this.options.client;
  }

  /** Offre en vigueur : PRO seulement avec un jeton valide pour cet appareil et à jour. */
  plan(): Plan {
    return this.status() === 'active' ? 'pro' : 'free';
  }

  entitlements(): Entitlements {
    return entitlements[this.plan()];
  }

  state(): LicenseState {
    const current = this.entitlements();
    return {
      plan: this.plan(),
      status: this.status(),
      refreshBefore: this.payload?.refreshBefore ?? null,
      conversionsUsed: this.options.monthlyUsage(),
      conversionsLimit: current.monthlyConversions,
      serviceAvailable: this.options.client.available,
    };
  }

  async activate(input: string): Promise<LicenseState> {
    const key = normalizeLicenseKey(input);
    if (!key) throw new AppError('VALIDATION', 'Cette clé n’a pas le bon format. Vérifiez-la.');
    const response = await this.call('/licenses/activate', {
      key,
      device: await this.deviceId(),
      appVersion: this.options.appVersion,
    });
    await this.save(tokenResponseSchema.parse(response).token);
    this.options.logger?.info('Licence PRO activée');
    return this.publish();
  }

  async deactivate(): Promise<LicenseState> {
    if (!this.token) return this.state();
    await this.call('/licenses/deactivate', { token: this.token });
    await this.clear();
    this.options.logger?.info('Licence désactivée sur cet appareil');
    return this.publish();
  }

  /** Clé perdue : code à 6 chiffres envoyé par e-mail (réponse identique si l'adresse est inconnue). */
  async requestRecovery(email: string): Promise<void> {
    await this.call('/licenses/recover/request', { email });
  }

  /** Bon code : nouvelle clé (l'ancienne ne marche plus), activée aussitôt sur cet appareil. */
  async verifyRecovery(email: string, code: string): Promise<{ key: string; state: LicenseState }> {
    const response = (await this.call('/licenses/recover/verify', { email, code })) as {
      key?: unknown;
    };
    if (typeof response.key !== 'string') {
      throw new AppError('INTERNAL', 'Réponse inattendue du service des licences.');
    }
    return { key: response.key, state: await this.activate(response.key) };
  }

  /** Revalidation si l'échéance est à moins de 7 jours (ou dépassée) ; silencieuse hors ligne. */
  async refreshIfDue(): Promise<void> {
    if (!this.token || !this.payload || !this.options.client.available) return;
    if (this.payload.refreshBefore - this.now() > REFRESH_AHEAD_DAYS * DAY) return;
    try {
      const response = await this.options.client.post('/licenses/refresh', { token: this.token });
      await this.save(tokenResponseSchema.parse(response).token);
      this.options.logger?.info('Licence revalidée');
      this.publish();
    } catch (error) {
      if (error instanceof LicenseApiError && ['REVOKED', 'INVALID_TOKEN'].includes(error.code)) {
        // Licence révoquée ou appareil libéré ailleurs : retour au Gratuit, sans perte.
        this.options.logger?.warn('Licence refusée par le serveur', { code: error.code });
        await this.clear();
        this.publish();
      } else {
        this.options.logger?.info('Revalidation impossible pour le moment', {
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /** Après une activation ou un changement de compteur : état envoyé à l'interface. */
  publish(): LicenseState {
    const state = this.state();
    this.options.onChange(state);
    return state;
  }

  private status(): LicenseState['status'] {
    if (!this.payload) return 'free';
    if (!this.device) return 'free';
    const status = licenseStatus(this.payload, this.device, this.now());
    if (status === 'valid') return 'active';
    return status === 'refresh-overdue' ? 'refresh-overdue' : 'free';
  }

  private async call(path: string, body: unknown): Promise<unknown> {
    try {
      return await this.options.client.post(path, body);
    } catch (error) {
      if (error instanceof LicenseApiError) {
        throw new AppError(
          error.code === 'RATE_LIMIT' ? 'LIMIT_REACHED' : 'VALIDATION',
          error.message,
        );
      }
      throw error;
    }
  }

  private async load(): Promise<void> {
    if (!existsSync(this.options.file)) return;
    try {
      const token = this.options.cipher.decrypt(await readFile(this.options.file));
      const payload = await verifyLicenseToken(
        token,
        await importLicensePublicKey(this.options.publicKey),
      );
      if (!payload) throw new Error('jeton invalide');
      this.token = token;
      this.payload = payload;
    } catch (error) {
      this.options.logger?.warn('Licence enregistrée illisible : offre Gratuit', { error });
    }
  }

  private async save(token: string): Promise<void> {
    const payload = await verifyLicenseToken(
      token,
      await importLicensePublicKey(this.options.publicKey),
    );
    if (!payload || payload.device !== (await this.deviceId())) {
      throw new AppError('INTERNAL', 'La licence reçue est invalide. Réessayez plus tard.');
    }
    const temporary = `${this.options.file}.tmp`;
    await writeFile(temporary, this.options.cipher.encrypt(token));
    await rename(temporary, this.options.file);
    this.token = token;
    this.payload = payload;
  }

  private async clear(): Promise<void> {
    this.token = undefined;
    this.payload = undefined;
    await rm(this.options.file, { force: true });
  }

  private async deviceId(): Promise<string> {
    this.device ??= await this.options.device;
    return this.device;
  }

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }
}
