// Pont avec l'extension : seule l'extension associée peut envoyer un lien ; un site ne peut ni
// le découvrir ni le piloter.
import type { ExtensionState, IncomingLink } from '@app/shared';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExtensionBridge } from '../src/core/extension/bridge';

let dir: string;
let bridge: ExtensionBridge;
let links: IncomingLink[];
let states: ExtensionState[];
let port: number;

/** Port libre de la machine. */
function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port: free } = server.address() as { port: number };
      server.close(() => resolve(free));
    });
  });
}

/** Requête HTTP brute : en-têtes `Host` et `Origin` choisis par le test. */
function call(
  method: string,
  path: string,
  { body, headers = {} }: { body?: string; headers?: Record<string, string> } = {},
): Promise<{ status: number; json: Record<string, unknown>; headers: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, method, path, headers: { Host: `127.0.0.1:${port}`, ...headers } },
      (res) => {
        let text = '';
        res.on('data', (chunk: Buffer) => (text += chunk.toString()));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            json: text ? (JSON.parse(text) as Record<string, unknown>) : {},
            headers: res.headers,
          }),
        );
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}

const auth = () => ({ Authorization: `Bearer ${bridge.state().code}` });
const send = (payload: object, headers: Record<string, string> = auth()) =>
  call('POST', '/v1/send', {
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json', ...headers },
  });

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'bridge-test-'));
  links = [];
  states = [];
  port = await freePort();
  bridge = new ExtensionBridge({
    port,
    codeFile: join(dir, 'extension-token'),
    onLink: (link) => links.push(link),
    onChange: (state) => states.push(state),
    appVersion: '0.1.0',
    appId: 'app-test',
  });
  await bridge.start();
});

afterEach(async () => {
  await bridge.stop();
  rmSync(dir, { recursive: true, force: true });
});

describe('ExtensionBridge', () => {
  it('extension associée : lien de page → Médias, fichier → Téléchargements, réponse 202', async () => {
    expect(bridge.state()).toMatchObject({ running: true, port, lastSeenAt: null });
    const hello = await call('GET', '/v1/hello', {
      headers: { ...auth(), Origin: 'chrome-extension://abcdefghijklmnop' },
    });
    expect(hello).toMatchObject({ status: 200, json: { app: 'app-test', version: '0.1.0' } });
    expect(hello.headers['access-control-allow-origin']).toBeUndefined();

    expect(
      await send({ url: 'https://www.youtube.com/watch?v=abc', kind: 'page', title: 'Clip' }),
    ).toMatchObject({ status: 202, json: { target: 'media' } });
    expect(
      await send(
        { url: 'https://exemple.org/logiciel.zip', kind: 'link' },
        {
          ...auth(),
          Origin: 'moz-extension://1234',
        },
      ),
    ).toMatchObject({ status: 202, json: { target: 'downloads' } });
    expect(links).toEqual([
      { target: 'media', url: 'https://www.youtube.com/watch?v=abc', title: 'Clip' },
      { target: 'downloads', url: 'https://exemple.org/logiciel.zip' },
    ]);
    expect(bridge.state().lastSeenAt).not.toBeNull();
  });

  it('sans le bon code, depuis une page web ou avec un Host étranger : refusé, rien ne s’ouvre', async () => {
    const page = { url: 'https://exemple.org/', kind: 'page' };
    expect((await send(page, {})).status).toBe(401);
    expect((await send(page, { Authorization: 'Bearer AAAA-AAAA-AAAA-AAAA-AAAA' })).status).toBe(
      401,
    );
    // Un site qui appelle 127.0.0.1 depuis le navigateur porte son origine.
    expect(
      (await send(page, { ...auth(), Origin: 'https://site-malveillant.example' })).status,
    ).toBe(403);
    // DNS rebinding : un nom de domaine qui pointe vers 127.0.0.1.
    expect(
      (
        await call('GET', '/v1/hello', {
          headers: { ...auth(), Host: `attaque.example:${port}` },
        })
      ).status,
    ).toBe(403);
    expect(links).toEqual([]);
  });

  it('adresses dangereuses, champs inconnus et corps trop gros refusés', async () => {
    expect((await send({ url: 'file:///C:/Windows/win.ini', kind: 'link' })).status).toBe(400);
    expect((await send({ url: 'javascript:alert(1)', kind: 'page' })).status).toBe(400);
    expect((await send({ url: 'https://exemple.org', kind: 'page', cmd: 'x' })).status).toBe(400);
    expect((await call('POST', '/v1/send', { body: 'pas du json', headers: auth() })).status).toBe(
      400,
    );
    expect(
      (await call('POST', '/v1/send', { body: 'x'.repeat(20_000), headers: auth() })).status,
    ).toBe(413);
    expect((await call('GET', '/autre', { headers: auth() })).status).toBe(404);
    expect(links).toEqual([]);
  });

  it('60 requêtes par minute au plus', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 61; i += 1) {
      statuses.push((await call('GET', '/v1/hello', { headers: auth() })).status);
    }
    expect(statuses.slice(0, 60).every((status) => status === 200)).toBe(true);
    expect(statuses[60]).toBe(429);
  });

  it('code conservé entre deux lancements ; « Nouveau code » invalide l’ancien', async () => {
    const first = bridge.state().code;
    expect(readFileSync(join(dir, 'extension-token'), 'utf8')).toBe(first);
    await bridge.stop();
    bridge = new ExtensionBridge({
      port,
      codeFile: join(dir, 'extension-token'),
      onLink: (link) => links.push(link),
      appVersion: '0.1.0',
      appId: 'app-test',
    });
    await bridge.start();
    expect(bridge.state().code).toBe(first);
    const old = { Authorization: `Bearer ${first}` };
    const renewed = bridge.newCode().code;
    expect(renewed).not.toBe(first);
    expect((await call('GET', '/v1/hello', { headers: old })).status).toBe(401);
    expect((await call('GET', '/v1/hello', { headers: auth() })).status).toBe(200);
  });

  it('port déjà occupé : pont signalé indisponible, sans planter', async () => {
    const other = new ExtensionBridge({
      port,
      codeFile: join(dir, 'autre-token'),
      onLink: () => undefined,
      onChange: (state) => states.push(state),
      appVersion: '0.1.0',
      appId: 'app-test',
    });
    await other.start();
    expect(other.state().running).toBe(false);
    expect(states.at(-1)?.running).toBe(false);
  });
});
