import {
  analyzeRequestSchema,
  downloadRequestSchema,
  EXTENSION_API,
  formatPairingCode,
  incomingTarget,
  sendRequestSchema,
  type DownloadRequest,
  type ExtensionState,
  type IncomingLink,
  type QuickOptions,
} from '@app/shared';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { AppError } from '../errors';
import type { Logger } from '../logger';

export interface ExtensionBridgeOptions {
  port: number;
  /** Fichier du code d'association (`userData/extension-token`). */
  codeFile: string;
  /** Lien reçu et validé : l'application ouvre le module concerné. */
  onLink: (link: IncomingLink) => void;
  onChange?: (state: ExtensionState) => void;
  /** Bouton sur les vidéos : qualités proposées pour une adresse. */
  onAnalyze?: (url: string, referer?: string) => Promise<QuickOptions>;
  /** Qualité choisie : tâche créée, fenêtre de progression ouverte. */
  onDownload?: (request: DownloadRequest) => Promise<{ jobId: string }>;
  appVersion: string;
  /** Identifiant de l'application renvoyé par `/v1/hello` (l'extension vérifie à qui elle parle). */
  appId: string;
  logger?: Logger;
  now?: () => number;
}

const MAX_BODY = 16 * 1024;
const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;

/**
 * Pont avec l'extension navigateur (§12) : serveur HTTP sur 127.0.0.1 seulement. Chaque requête
 * porte le code d'association ; l'en-tête `Host` doit désigner 127.0.0.1 (DNS rebinding) et une
 * page web (en-tête `Origin` http(s)) est refusée. Aucun en-tête CORS : un site ne lit rien.
 */
export class ExtensionBridge {
  private server: Server | undefined;
  private running = false;
  private code: string;
  private lastSeenAt: number | null = null;
  private requests: number[] = [];

  constructor(private readonly options: ExtensionBridgeOptions) {
    this.code = this.readOrCreateCode();
  }

  state(): ExtensionState {
    return {
      port: this.options.port,
      running: this.running,
      code: this.code,
      lastSeenAt: this.lastSeenAt,
    };
  }

  /** Démarre l'écoute ; un port occupé laisse le pont indisponible (signalé dans Réglages). */
  start(): Promise<void> {
    return new Promise((resolve) => {
      const server = createServer((req, res) => {
        this.handle(req, res).catch((error: unknown) => {
          this.options.logger?.warn('Requête de l’extension en échec', { error });
          if (!res.headersSent) this.reply(res, 500, { error: 'INTERNAL' });
        });
      });
      server.once('error', (error: NodeJS.ErrnoException) => {
        this.options.logger?.warn('Pont avec l’extension indisponible', {
          port: this.options.port,
          code: error.code,
        });
        this.running = false;
        this.publish();
        resolve();
      });
      server.listen(this.options.port, '127.0.0.1', () => {
        this.server = server;
        this.running = true;
        this.options.logger?.info('Pont avec l’extension à l’écoute', { port: this.options.port });
        this.publish();
        resolve();
      });
    });
  }

  stop(): Promise<void> {
    const server = this.server;
    this.server = undefined;
    this.running = false;
    return new Promise((resolve) => {
      if (!server) return resolve();
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }

  /** Nouveau code d'association : l'ancien cesse aussitôt de fonctionner. */
  newCode(): ExtensionState {
    this.code = formatPairingCode(randomBytes(13));
    writeFileSync(this.options.codeFile, this.code, { mode: 0o600 });
    this.options.logger?.info('Nouveau code d’association de l’extension');
    this.publish();
    return this.state();
  }

  private readOrCreateCode(): string {
    if (existsSync(this.options.codeFile)) {
      const stored = readFileSync(this.options.codeFile, 'utf8').trim();
      if (/^([0-9A-Z]{4}-){4}[0-9A-Z]{4}$/.test(stored)) return stored;
    }
    const code = formatPairingCode(randomBytes(13));
    writeFileSync(this.options.codeFile, code, { mode: 0o600 });
    return code;
  }

  private publish(): void {
    this.options.onChange?.(this.state());
  }

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }

  private reply(res: ServerResponse, status: number, body: object): void {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(JSON.stringify(body));
  }

  /** Requête venant de l'extension et non d'un site, avec le bon code. */
  private allowed(req: IncomingMessage): number | null {
    const host = req.headers.host ?? '';
    if (host !== `127.0.0.1:${this.options.port}` && host !== `localhost:${this.options.port}`) {
      return 403;
    }
    const origin = req.headers.origin;
    if (origin && !/^(chrome-extension|moz-extension|extension):\/\//.test(origin)) return 403;
    const now = this.now();
    this.requests = this.requests.filter((time) => now - time < RATE_WINDOW_MS);
    if (this.requests.length >= RATE_LIMIT) return 429;
    this.requests.push(now);
    const given = Buffer.from(/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '');
    const expected = Buffer.from(this.code);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return 401;
    return null;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const refused = this.allowed(req);
    if (refused !== null) {
      req.resume();
      return this.reply(res, refused, {
        error: refused === 401 ? 'PAIRING' : refused === 429 ? 'RATE_LIMIT' : 'FORBIDDEN',
      });
    }
    const path = (req.url ?? '').split('?')[0];
    if (req.method === 'GET' && path === `${EXTENSION_API}/hello`) {
      req.resume();
      this.seen();
      return this.reply(res, 200, { app: this.options.appId, version: this.options.appVersion });
    }
    if (req.method !== 'POST') {
      req.resume();
      return this.reply(res, 404, { error: 'NOT_FOUND' });
    }
    const body = await readBody(req);
    if (body === null) return this.reply(res, 413, { error: 'TOO_LARGE' });
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return this.reply(res, 400, { error: 'VALIDATION' });
    }
    const { onAnalyze, onDownload } = this.options;
    if (path === `${EXTENSION_API}/analyze` && onAnalyze) {
      const parsed = analyzeRequestSchema.safeParse(json);
      if (!parsed.success) return this.reply(res, 400, { error: 'VALIDATION' });
      this.seen();
      const { url, referer } = parsed.data;
      return this.answer(res, () => onAnalyze(url, referer));
    }
    if (path === `${EXTENSION_API}/download` && onDownload) {
      const parsed = downloadRequestSchema.safeParse(json);
      if (!parsed.success) return this.reply(res, 400, { error: 'VALIDATION' });
      this.seen();
      this.options.logger?.info('Téléchargement demandé par l’extension', {
        choice: parsed.data.choice.kind,
      });
      return this.answer(res, () => onDownload(parsed.data), 201);
    }
    if (path === `${EXTENSION_API}/send`) {
      const parsed = sendRequestSchema.safeParse(json);
      if (!parsed.success) return this.reply(res, 400, { error: 'VALIDATION' });
      const { url, title, referer } = parsed.data;
      const target = incomingTarget(url);
      this.seen();
      this.options.logger?.info('Lien reçu de l’extension', {
        target,
        kind: parsed.data.kind,
        referer: referer !== undefined,
      });
      this.options.onLink({
        target,
        url,
        ...(title ? { title } : {}),
        ...(referer ? { referer } : {}),
      });
      return this.reply(res, 202, { target });
    }
    return this.reply(res, 404, { error: 'NOT_FOUND' });
  }

  /** Réponse d'une action de l'application ; son message d'erreur est transmis tel quel. */
  private async answer(res: ServerResponse, action: () => Promise<object>, status = 200) {
    try {
      this.reply(res, status, await action());
    } catch (error) {
      this.reply(res, 422, {
        error: error instanceof AppError ? error.code : 'INTERNAL',
        message: error instanceof AppError ? error.message : 'Action impossible.',
      });
    }
  }

  private seen(): void {
    this.lastSeenAt = this.now();
    this.publish();
  }
}

/** Corps de la requête (texte), `null` au-delà de 16 Ko. */
function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // Au-delà de la limite : la suite est lue sans être gardée, la réponse reste possible.
      if (size <= MAX_BODY) chunks.push(chunk);
    });
    req.on('end', () => resolve(size > MAX_BODY ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
