// Échanges avec l'application, uniquement sur 127.0.0.1 (§12) : rien ne sort de l'ordinateur.
import {
  EXTENSION_API,
  EXTENSION_PORT,
  type DownloadRequest,
  type IncomingTarget,
  type QuickOptions,
  type SendKind,
} from '@app/shared/extension-values';

export interface Pairing {
  port: number;
  code: string;
}

/**
 * Résultat d'un appel : réussite, application fermée, code refusé, autre erreur (avec le message
 * de l'application quand elle en donne un, en français).
 */
export type AppResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: 'offline' | 'unpaired' | 'failed'; message?: string };

/** Port de l'application : fixe (§12), sauf réglage enregistré (tests de bout en bout). */
export async function storedPort(): Promise<number> {
  const stored = await chrome.storage.local.get('port');
  return typeof stored.port === 'number' ? stored.port : EXTENSION_PORT;
}

/** Association enregistrée (code d'association et port de l'application). */
export async function readPairing(): Promise<Pairing | null> {
  const stored = await chrome.storage.local.get('code');
  return typeof stored.code === 'string' ? { port: await storedPort(), code: stored.code } : null;
}

export async function savePairing(code: string): Promise<void> {
  await chrome.storage.local.set({ code });
}

export async function forgetPairing(): Promise<void> {
  await chrome.storage.local.remove('code');
}

async function call<T>(
  pairing: Pairing,
  path: string,
  init: { method: 'GET' | 'POST'; body?: object },
): Promise<AppResult<T>> {
  let response: Response;
  try {
    response = await fetch(`http://127.0.0.1:${pairing.port}${EXTENSION_API}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${pairing.code}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      // Aucun cookie ni cache : seul le code d'association identifie l'extension.
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch {
    return { ok: false, reason: 'offline' };
  }
  if (response.status === 401) return { ok: false, reason: 'unpaired' };
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
    return {
      ok: false,
      reason: 'failed',
      ...(typeof body?.message === 'string' ? { message: body.message } : {}),
    };
  }
  return { ok: true, value: (await response.json()) as T };
}

/** Qualités proposées pour une vidéo (bouton sur les vidéos). */
export function analyzeInApp(
  pairing: Pairing,
  url: string,
  referer?: string,
): Promise<AppResult<QuickOptions>> {
  return call(pairing, '/analyze', {
    method: 'POST',
    body: { url, ...(isWebUrl(referer) ? { referer } : {}) },
  });
}

/** Referer transmis à l'application : adresse http(s) seulement (jamais `file:`, `chrome:`…). */
export function isWebUrl(url: string | undefined): url is string {
  return url !== undefined && url.length <= 4096 && /^https?:\/\//i.test(url);
}

/** Qualité choisie : l'application lance le téléchargement et ouvre sa fenêtre de progression. */
export function downloadInApp(
  pairing: Pairing,
  request: DownloadRequest,
): Promise<AppResult<{ jobId: string }>> {
  return call(pairing, '/download', {
    method: 'POST',
    body: withReferer({
      ...request,
      ...(request.title ? { title: request.title.slice(0, 500) } : {}),
    }),
  });
}

function withReferer<T extends { referer?: string }>(body: T): T {
  if (isWebUrl(body.referer)) return body;
  const { referer: _ignored, ...rest } = body;
  return rest as T;
}

/** Vérifie le code auprès de l'application. */
export function hello(pairing: Pairing): Promise<AppResult<{ app: string; version: string }>> {
  return call(pairing, '/hello', { method: 'GET' });
}

/** Envoie une adresse : l'application ouvre Médias ou Téléchargements. */
export function sendToApp(
  pairing: Pairing,
  request: { url: string; kind: SendKind; title?: string; referer?: string },
): Promise<AppResult<{ target: IncomingTarget }>> {
  return call(pairing, '/send', {
    method: 'POST',
    body: withReferer({
      ...request,
      ...(request.title ? { title: request.title.slice(0, 300) } : {}),
    }),
  });
}
