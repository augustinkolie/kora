import 'reflect-metadata';
import { Module, type DynamicModule, type INestApplication } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory, Reflector } from '@nestjs/core';
import {
  getOptionsToken,
  getStorageToken,
  ThrottlerGuard,
  ThrottlerModule,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { CONFIG, type Config } from './config';
import { LicensesController, StatusController } from './controllers';
import { ApiExceptionFilter } from './errors';
import { LicensesService } from './licenses.service';
import { MailService } from './mail.service';
import { CinetPayProvider } from './payments/cinetpay.provider';
import { PAYMENT_PROVIDER } from './payments/payment-provider';
import { PrismaService } from './prisma.service';
import { loadSigningKeys, SIGNING_KEYS } from './security';

// Module NestJS : la classe ne sert que de support au décorateur et à `register`.
@Module({})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
class AppModule {
  static register(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [
        // Limitation de débit sur toutes les routes publiques (§10.3).
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: config.RATE_LIMIT }]),
      ],
      controllers: [LicensesController, StatusController],
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: SIGNING_KEYS, useFactory: () => loadSigningKeys(config.LICENSE_PRIVATE_KEY) },
        { provide: PAYMENT_PROVIDER, useFactory: () => new CinetPayProvider(config) },
        PrismaService,
        MailService,
        LicensesService,
        {
          // Dépendances explicites : esbuild (tsx, tsup) n'émet pas les métadonnées de types.
          provide: APP_GUARD,
          useFactory: (
            options: ThrottlerModuleOptions,
            storage: ThrottlerStorage,
            reflector: Reflector,
          ) => new ThrottlerGuard(options, storage, reflector),
          inject: [getOptionsToken(), getStorageToken(), Reflector],
        },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
      ],
    };
  }
}

/** Application prête à écouter (utilisée par `main.ts` et par les tests). */
export async function createApp(config: Config): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.register(config), { logger: ['error', 'warn'] });
  app.enableShutdownHooks();
  // Le site vitrine appelle l'API depuis le navigateur : son origine seule est autorisée.
  if (config.SITE_URL) {
    app.enableCors({ origin: new URL(config.SITE_URL).origin, methods: ['GET', 'POST'] });
  }
  return app;
}
