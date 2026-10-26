import { Logger } from '@nestjs/common';
import { createApp } from './app';
import { loadConfig } from './config';

/** Serveur de licences (§10.3) : configuration lue dans l'environnement (voir .env.example). */
const config = loadConfig();
const app = await createApp(config);
await app.listen(config.PORT, '0.0.0.0');
new Logger('licences').log(`Serveur de licences prêt sur le port ${config.PORT}`);
