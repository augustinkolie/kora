import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import type { ProcessRegistry } from '../jobs/process-registry';
import type { Logger } from '../logger';
import { killProcessTree } from '../process';
import { Aria2Rpc } from './rpc';

export interface Aria2DaemonOptions {
  aria2Path: string;
  /** Options globales passées au démarrage, en plus des options de base. */
  extraArgs?: () => string[];
  /** Appelé à chaque (re)démarrage réussi, avec la nouvelle connexion. */
  onReady?: (rpc: Aria2Rpc, generation: number) => void;
  registry?: ProcessRegistry;
  logger?: Logger;
  /** Délais avant chaque nouvelle tentative après un plantage (§7.1 : 3 essais, délai croissant). */
  restartDelaysMs?: readonly number[];
}

export type Aria2DaemonState = 'stopped' | 'starting' | 'ready' | 'failed';

/** Port TCP libre sur la boucle locale. */
export function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() =>
        typeof address === 'object' && address ? resolve(address.port) : reject(new Error('port')),
      );
    });
  });
}

/** Options de base du démon (§7.1) : RPC local et protégé, reprise, aucune session aria2. */
export function daemonArgs(port: number, secret: string): string[] {
  return [
    '--enable-rpc=true',
    '--rpc-listen-all=false',
    `--rpc-listen-port=${port}`,
    `--rpc-secret=${secret}`,
    '--rpc-max-request-size=16M',
    // La file des tâches de l'application décide de ce qui s'exécute ; aria2 ne fait pas attendre.
    '--max-concurrent-downloads=64',
    '--continue=true',
    // État de reprise (`.aria2`) enregistré chaque seconde : rien de perdu à une coupure de courant.
    '--auto-save-interval=1',
    '--max-connection-per-server=16',
    '--min-split-size=1M',
    process.platform === 'win32' ? '--file-allocation=none' : '--file-allocation=falloc',
    '--disk-cache=16M',
    '--auto-file-renaming=true',
    '--allow-overwrite=false',
    '--max-tries=0',
    '--retry-wait=5',
    '--connect-timeout=15',
    '--timeout=30',
    '--check-certificate=true',
    // BitTorrent : pas de partage après la fin (économie de data), métadonnées des magnets gardées.
    '--seed-time=0',
    '--bt-save-metadata=true',
    '--bt-remove-unselected-file=true',
    '--enable-dht=true',
    '--bt-enable-lpd=true',
    '--follow-torrent=mem',
    `--stop-with-process=${process.pid}`,
    '--console-log-level=warn',
    '--summary-interval=0',
    '--enable-color=false',
  ];
}

/**
 * Démon aria2 lancé une fois au démarrage (§7.1) : port libre, secret aléatoire de 32 octets,
 * redémarrage automatique en cas de plantage. Chaque redémarrage incrémente `generation` :
 * les téléchargements suivis doivent alors être réajoutés (leur fichier `.aria2` permet de
 * reprendre sans recommencer).
 */
export class Aria2Daemon {
  private child: ChildProcess | undefined;
  private rpc: Aria2Rpc | undefined;
  private waiters: Array<{ resolve: (rpc: Aria2Rpc) => void; reject: (error: Error) => void }> = [];
  private stopping = false;
  private failures = 0;
  private generationValue = 0;
  private stateValue: Aria2DaemonState = 'stopped';

  constructor(private readonly options: Aria2DaemonOptions) {}

  get state(): Aria2DaemonState {
    return this.stateValue;
  }

  get generation(): number {
    return this.generationValue;
  }

  start(): void {
    if (this.stateValue === 'starting' || this.stateValue === 'ready') return;
    this.stopping = false;
    void this.launch();
  }

  /** Connexion prête ; attend le (re)démarrage en cours. Rejette si aria2 n'a pas pu démarrer. */
  ready(): Promise<Aria2Rpc> {
    if (this.rpc?.isOpen && this.stateValue === 'ready') return Promise.resolve(this.rpc);
    if (this.stateValue === 'failed') return Promise.reject(new Error('aria2 n’a pas pu démarrer'));
    if (this.stateValue === 'stopped') this.start();
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }));
  }

  /** Arrêt volontaire (fermeture de l'application). */
  stop(): void {
    this.stopping = true;
    this.stateValue = 'stopped';
    this.rpc?.close();
    if (this.child) killProcessTree(this.child);
  }

  private async launch(): Promise<void> {
    this.stateValue = 'starting';
    const { logger } = this.options;
    try {
      const port = await findFreePort();
      const secret = randomBytes(32).toString('hex');
      const child = spawn(
        this.options.aria2Path,
        [...daemonArgs(port, secret), ...(this.options.extraArgs?.() ?? [])],
        {
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'ignore', 'pipe'],
        },
      );
      this.child = child;
      if (child.pid !== undefined)
        this.options.registry?.register(child.pid, this.options.aria2Path);
      let stderr = '';
      child.stderr?.setEncoding('utf8');
      child.stderr?.on('data', (chunk: string) => {
        stderr = (stderr + chunk).slice(-2000);
      });
      child.on('exit', (code) => {
        if (child.pid !== undefined) this.options.registry?.unregister(child.pid);
        if (this.child === child) this.onExit(code, stderr);
      });
      // Lancement impossible (exécutable absent…) : l'erreur Node contient les arguments, donc
      // le secret RPC ; seul un message sans arguments est transmis.
      const spawnError = new Promise<never>((_resolve, reject) => {
        child.once('error', (error: NodeJS.ErrnoException) => {
          if (this.child === child) this.child = undefined;
          reject(new Error(`aria2 n’a pas pu être lancé (${error.code ?? 'erreur'})`));
        });
      });
      spawnError.catch(() => undefined);

      const rpc = await Promise.race([this.connectWithRetry(port, secret, child), spawnError]);
      this.rpc = rpc;
      this.failures = 0;
      this.generationValue += 1;
      this.stateValue = 'ready';
      logger?.info(`aria2 prêt (génération ${this.generationValue})`, { port });
      this.options.onReady?.(rpc, this.generationValue);
      for (const waiter of this.waiters.splice(0)) waiter.resolve(rpc);
    } catch (error) {
      logger?.error('Démarrage d’aria2 impossible', error);
      if (this.child) killProcessTree(this.child);
      this.scheduleRestart();
    }
  }

  private async connectWithRetry(
    port: number,
    secret: string,
    child: ChildProcess,
  ): Promise<Aria2Rpc> {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (child.exitCode !== null) throw new Error(`aria2 s’est arrêté (code ${child.exitCode})`);
      try {
        const rpc = await Aria2Rpc.connect(port, secret);
        await rpc.call('aria2.getVersion');
        return rpc;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    throw new Error('Le RPC d’aria2 ne répond pas');
  }

  private onExit(code: number | null, stderr: string): void {
    this.child = undefined;
    this.rpc = undefined;
    if (this.stopping) return;
    this.options.logger?.warn('aria2 s’est arrêté de façon inattendue', {
      code,
      stderr: stderr.trim(),
    });
    this.scheduleRestart();
  }

  private scheduleRestart(): void {
    if (this.stopping) return;
    const delays = this.options.restartDelaysMs ?? [1000, 2000, 4000];
    const delay = delays[this.failures];
    if (delay === undefined) {
      this.stateValue = 'failed';
      this.options.logger?.error('aria2 ne redémarre plus après plusieurs échecs');
      for (const waiter of this.waiters.splice(0))
        waiter.reject(new Error('aria2 n’a pas pu démarrer'));
      return;
    }
    this.failures += 1;
    this.stateValue = 'starting';
    setTimeout(() => void this.launch(), delay);
  }
}
