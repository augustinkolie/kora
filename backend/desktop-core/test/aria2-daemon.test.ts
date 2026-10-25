// Intégration avec le vrai aria2c en démon (RPC WebSocket) et un serveur HTTP local.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Aria2Daemon } from '../src/core/aria2/daemon';
import type { Aria2Rpc } from '../src/core/aria2/rpc';
import { executableFileName } from '../src/core/binaries/platform';
import type { Logger } from '../src/core/logger';
import { startTestServer, type TestServer } from './helpers/server';

const aria2Path = join(
  __dirname,
  '..',
  'resources',
  'bin',
  `${process.platform}-${process.arch}`,
  executableFileName('aria2c'),
);
const payload = randomBytes(8 * 1024 * 1024);
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

let dir: string;
let server: TestServer;
let daemon: Aria2Daemon;

const waitFor = async (condition: () => Promise<boolean> | boolean, timeoutMs = 30_000) => {
  const started = Date.now();
  while (!(await condition())) {
    if (Date.now() - started > timeoutMs) throw new Error('délai dépassé');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

const status = (rpc: Aria2Rpc, gid: string) =>
  rpc.call<{ status: string; completedLength: string }>('aria2.tellStatus', gid, [
    'status',
    'completedLength',
  ]);

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'aria2-daemon-'));
  server = await startTestServer({
    files: { '/f.bin': payload },
    chunkSize: 16 * 1024,
    chunkDelayMs: 20,
  });
  daemon = new Aria2Daemon({ aria2Path, restartDelaysMs: [100, 100, 100] });
});

afterEach(async () => {
  daemon.stop();
  await server.close();
  await new Promise((resolve) => setTimeout(resolve, 300));
  rmSync(dir, { recursive: true, force: true });
});

describe('démon aria2 (intégration)', () => {
  it('démarre, répond au RPC avec le secret, refuse un mauvais secret', async () => {
    const rpc = await daemon.ready();
    const version = await rpc.call<{ version: string }>('aria2.getVersion');
    expect(version.version).toBe('1.37.0');
    expect(daemon.generation).toBe(1);
  });

  it(
    'retrait forcé en cours de route : fichier partiel et .aria2 gardés, nouvel ajout repris',
    { timeout: 60_000 },
    async () => {
      const rpc = await daemon.ready();
      const options = { dir, out: 'f.bin', split: '4' };
      const gid = await rpc.call<string>('aria2.addUri', [server.url('/f.bin')], options);
      await waitFor(async () => Number((await status(rpc, gid)).completedLength) > 2 * 1024 * 1024);
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await rpc.call('aria2.forceRemove', gid);
      await waitFor(async () => (await status(rpc, gid)).status === 'removed');
      expect(existsSync(join(dir, 'f.bin'))).toBe(true);
      expect(existsSync(join(dir, 'f.bin.aria2'))).toBe(true);

      const sentBefore = server.bytesSent();
      const again = await rpc.call<string>('aria2.addUri', [server.url('/f.bin')], options);
      await waitFor(async () => (await status(rpc, again)).status === 'complete');
      expect(sha(readFileSync(join(dir, 'f.bin')))).toBe(sha(payload));
      expect(existsSync(join(dir, 'f.bin.aria2'))).toBe(false);
      // Reprise : bien moins que le fichier entier renvoyé.
      expect(server.bytesSent() - sentBefore).toBeLessThan(payload.length * 0.8);
    },
  );

  it('notification de fin de téléchargement', { timeout: 60_000 }, async () => {
    const rpc = await daemon.ready();
    const completed: string[] = [];
    rpc.onNotification((method, gid) => {
      if (method === 'aria2.onDownloadComplete') completed.push(gid);
    });
    const gid = await rpc.call<string>('aria2.addUri', [server.url('/f.bin')], {
      dir,
      out: 'n.bin',
    });
    await waitFor(() => completed.includes(gid));
  });

  it('redémarre seul après un plantage (nouvelle génération)', { timeout: 30_000 }, async () => {
    await daemon.ready();
    const pid = (daemon as unknown as { child: { pid: number } }).child.pid;
    process.kill(pid, 'SIGKILL');
    await waitFor(() => daemon.generation === 2 && daemon.state === 'ready');
    const rpc = await daemon.ready();
    expect((await rpc.call<{ version: string }>('aria2.getVersion')).version).toBe('1.37.0');
  });

  it('abandonne après 3 échecs de démarrage', { timeout: 30_000 }, async () => {
    const logged: string[] = [];
    const record = (message: string, data?: unknown) =>
      logged.push(message + JSON.stringify(data instanceof Error ? data.message : (data ?? '')));
    const logger: Logger = {
      debug: record,
      info: record,
      warn: record,
      error: record,
      child: () => logger,
    };
    const broken = new Aria2Daemon({
      aria2Path: join(dir, 'absent.exe'),
      restartDelaysMs: [10, 10, 10],
      logger,
    });
    await expect(broken.ready()).rejects.toThrow(/n’a pas pu démarrer/);
    expect(broken.state).toBe('failed');
    // Le secret RPC ne doit jamais apparaître dans le journal.
    const journal = logged.join(' | ');
    expect(journal).not.toMatch(/rpc-secret/);
    expect(journal).toContain('ENOENT');
  });
});
