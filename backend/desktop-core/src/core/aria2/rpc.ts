/**
 * Client JSON-RPC d'aria2 sur WebSocket (§7.1) : `ws://127.0.0.1:<port>/jsonrpc`, jeton secret
 * ajouté à chaque appel, notifications (`aria2.onDownloadComplete`…) transmises aux abonnés.
 */

export type Aria2Notification =
  | 'aria2.onDownloadStart'
  | 'aria2.onDownloadPause'
  | 'aria2.onDownloadStop'
  | 'aria2.onDownloadComplete'
  | 'aria2.onDownloadError'
  | 'aria2.onBtDownloadComplete';

export class Aria2RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = 'Aria2RpcError';
  }
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const CALL_TIMEOUT_MS = 15_000;

export class Aria2Rpc {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly notificationListeners = new Set<
    (method: Aria2Notification, gid: string) => void
  >();
  private readonly closeListeners = new Set<() => void>();
  private closed = false;

  private constructor(
    private readonly socket: WebSocket,
    private readonly secret: string,
  ) {
    socket.addEventListener('message', (event) => this.onMessage(String(event.data)));
    socket.addEventListener('close', () => this.handleClose());
  }

  /** Ouvre la connexion ; rejette si le serveur ne répond pas. */
  static connect(port: number, secret: string): Promise<Aria2Rpc> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/jsonrpc`);
      const fail = () => reject(new Error('Connexion RPC impossible'));
      socket.addEventListener('error', fail, { once: true });
      socket.addEventListener(
        'open',
        () => {
          socket.removeEventListener('error', fail);
          resolve(new Aria2Rpc(socket, secret));
        },
        { once: true },
      );
    });
  }

  call<T>(method: string, ...params: unknown[]): Promise<T> {
    return this.send<T>(method, [`token:${this.secret}`, ...params]);
  }

  private send<T>(method: string, params: unknown[]): Promise<T> {
    if (this.closed) return Promise.reject(new Error('Connexion RPC fermée'));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Délai dépassé pour ${method}`));
      }, CALL_TIMEOUT_MS);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      this.socket.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
    });
  }

  /** Plusieurs appels en un aller-retour (`system.multicall`). */
  async multicall<T extends unknown[]>(calls: Array<[string, ...unknown[]]>): Promise<T> {
    if (calls.length === 0) return [] as unknown as T;
    // Le jeton se place dans chaque appel groupé, pas devant `system.multicall` lui-même.
    const results = await this.send<unknown[]>('system.multicall', [
      calls.map(([methodName, ...params]) => ({
        methodName,
        params: [`token:${this.secret}`, ...params],
      })),
    ]);
    // Chaque résultat est `[valeur]` en cas de succès, ou `{ code, message }` en cas d'erreur.
    return results.map((entry) =>
      Array.isArray(entry)
        ? entry[0]
        : new Aria2RpcError(
            (entry as { code: number }).code,
            (entry as { message: string }).message,
          ),
    ) as T;
  }

  onNotification(listener: (method: Aria2Notification, gid: string) => void): () => void {
    this.notificationListeners.add(listener);
    return () => this.notificationListeners.delete(listener);
  }

  onClose(listener?: () => void): void {
    if (!listener) return;
    if (this.closed) listener();
    else this.closeListeners.add(listener);
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  close(): void {
    this.socket.close();
  }

  private onMessage(raw: string): void {
    let message: {
      id?: number;
      result?: unknown;
      error?: { code: number; message: string };
      method?: Aria2Notification;
      params?: Array<{ gid: string }>;
    };
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (message.id !== undefined) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error)
        pending.reject(new Aria2RpcError(message.error.code, message.error.message));
      else pending.resolve(message.result);
      return;
    }
    if (message.method) {
      for (const params of message.params ?? []) {
        for (const listener of this.notificationListeners) listener(message.method, params.gid);
      }
    }
  }

  private handleClose(): void {
    if (this.closed) return;
    this.closed = true;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Connexion RPC fermée'));
    }
    this.pending.clear();
    for (const listener of this.closeListeners) listener();
    this.closeListeners.clear();
  }
}
