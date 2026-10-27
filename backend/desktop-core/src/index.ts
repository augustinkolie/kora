import {
  brand,
  checkoutResponseSchema,
  droppedFilesSchema,
  EXTENSION_PORT,
  networkModules,
  ipcContract,
  windowBackground,
  type IncomingLink,
  type QuickOptions,
  type DownloadCategory,
  categoryOf,
  fileNameFromUrl,
  incomingTarget,
  type ResolvedTheme,
  type ThemePreference,
} from '@app/shared';
import {
  app,
  ipcMain,
  nativeTheme,
  net,
  powerMonitor,
  safeStorage,
  session,
  shell,
  type BrowserWindow,
} from 'electron';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { totalmem, cpus } from 'node:os';
import { join } from 'node:path';
import { Aria2Daemon } from './core/aria2/daemon';
import { startBinaryManager } from './core/binaries';
import type { BinaryManager } from './core/binaries/manager';
import { openDatabase, type Db } from './core/db';
import { DownloadsService } from './core/downloads/service';
import { ConverterService } from './core/converter/service';
import { NetworkMonitor } from './core/datasaver/network';
import { DataSaverService } from './core/datasaver/service';
import { DataUsage } from './core/datasaver/usage';
import { ExtensionBridge } from './core/extension/bridge';
import { MediaRegistry } from './core/trimmer/registry';
import { TrimmerService } from './core/trimmer/service';
import { JobFiles } from './core/jobs/files';
import { LicenseClient } from './core/license/client';
import { deviceFingerprint } from './core/license/device';
import { EntitlementService } from './core/license/entitlements';
import { LicenseService } from './core/license/service';
import { GrantedFiles } from './core/jobs/granted-files';
import { ProcessRegistry } from './core/jobs/process-registry';
import { ProcessRunner } from './core/jobs/process-runner';
import { JobQueue } from './core/jobs/queue';
import { JobRepository } from './core/jobs/repository';
import { createTestCounterExecutor } from './core/jobs/test-counter';
import { createLogger, type Logger } from './core/logger';
import { MediaService } from './core/media/service';
import { resolvePaths } from './core/paths';
import { SettingsService } from './core/settings';
import { isModestHardware, resolveModestMode } from './core/system';
import { batchModeFor, createEventEmitter, ProgressBatcher } from './ipc/events';
import { createHandlers } from './ipc/handlers';
import { createRouter, DROP_CHANNEL, EVENT_PREFIX, INVOKE_PREFIX } from './ipc/router';
import { handleMediaProtocol, registerMediaScheme } from './media-protocol';
import { createSystemApi } from './system-api';
import { createMainWindow, createProgressWindow, isUiUrl, type UiSource } from './window';
import { AppError } from './core/errors';

const startedAt = performance.now();

app.setName(brand.productName);
// Protocole de lecture des fichiers locaux (§7.4), déclaré avant le démarrage d'Electron.
registerMediaScheme();
if (process.platform === 'win32') app.setAppUserModelId(brand.appId);

/** Dossier de données isolé (tests de bout en bout) ; sinon le dossier standard du système. */
if (process.env.APP_USER_DATA_DIR) app.setPath('userData', process.env.APP_USER_DATA_DIR);

function resolveUi(): UiSource {
  const devUrl = process.env.APP_UI_URL;
  if (devUrl && !app.isPackaged) return { kind: 'url', url: devUrl };
  // Production : l'UI construite est copiée dans les ressources (electron-builder, extraResources).
  // Hors paquet (tests de bout en bout), on charge le build de desktop-ui.
  const uiDir = app.isPackaged
    ? join(process.resourcesPath, 'ui')
    : (process.env.APP_UI_DIR ??
      join(__dirname, '..', '..', '..', 'frontend', 'desktop-ui', 'dist'));
  return { kind: 'file', path: join(uiDir, 'index.html') };
}

function resolveTheme(preference: ThemePreference): ResolvedTheme {
  nativeTheme.themeSource = preference;
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

function hardenSessions(logger: Logger): void {
  // Aucune permission web (caméra, micro, notifications web, géolocalisation…) n'est accordée à l'UI.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
    logger.warn('Permission refusée', { permission });
    callback(false);
  });
  session.defaultSession.setPermissionCheckHandler(() => false);

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });
}

function main(): void {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  let mainWindow: BrowserWindow | undefined;
  let db: Db | undefined;
  let binaryManager: BinaryManager | undefined;
  let jobQueue: JobQueue | undefined;
  let aria2: Aria2Daemon | undefined;
  let dataSaver: DataSaverService | undefined;
  let networkMonitor: NetworkMonitor | undefined;
  let licenseService: LicenseService | undefined;
  let extensionBridge: ExtensionBridge | undefined;
  let logger: Logger | undefined;

  process.on('uncaughtException', (error) => logger?.error('Exception non interceptée', error));
  process.on('unhandledRejection', (reason) =>
    logger?.error('Promesse rejetée non interceptée', reason),
  );

  /** Fenêtre ramenée au premier plan (deuxième lancement, lien reçu de l'extension). */
  function bringToFront(): void {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    // Windows refuse parfois le premier plan à une application en arrière-plan : la fenêtre
    // passe brièvement au-dessus des autres, et clignote dans la barre des tâches sinon.
    if (!mainWindow.isFocused()) {
      mainWindow.setAlwaysOnTop(true);
      mainWindow.setAlwaysOnTop(false);
      mainWindow.flashFrame(true);
    }
  }

  app.on('second-instance', bringToFront);

  app.on('window-all-closed', () => app.quit());

  app.on('will-quit', () => {
    // Les téléchargements et tâches interrompus reprendront au prochain lancement.
    jobQueue?.shutdown();
    dataSaver?.stop();
    licenseService?.stop();
    void extensionBridge?.stop();
    networkMonitor?.stop();
    aria2?.stop();
    binaryManager?.dispose();
    db?.close();
    logger?.info('Arrêt de l’application');
  });

  void app.whenReady().then(() => {
    const paths = resolvePaths(app.getPath('userData'));
    const log = createLogger({ dir: paths.logs, console: !app.isPackaged });
    logger = log;
    log.info(`Démarrage ${brand.productName} ${app.getVersion()}`, {
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
    });

    hardenSessions(log);

    const database = openDatabase(paths.database, log.child('db'));
    db = database;
    const settings = new SettingsService(database, log.child('settings'));
    const modestHardware = isModestHardware({
      totalMemoryBytes: totalmem(),
      logicalCores: cpus().length,
    });
    const ui = resolveUi();

    // Fenêtres de progression des téléchargements lancés depuis le navigateur (une par tâche).
    const progressWindows = new Map<string, BrowserWindow>();
    // Événements envoyés à toutes les fenêtres de l'interface (principale et progression).
    const emit = createEventEmitter((event, payload) => {
      for (const target of [mainWindow, ...progressWindows.values()]) {
        if (target && !target.isDestroyed()) {
          target.webContents.send(`${EVENT_PREFIX}${event}`, payload);
        }
      }
    }, log.child('events'));
    const progress = new ProgressBatcher((batch) => emit('jobs:progress', batch));

    const updateBatchMode = () => {
      const shown = (target: BrowserWindow | undefined) =>
        Boolean(target && !target.isDestroyed() && target.isVisible() && !target.isMinimized());
      const visible = shown(mainWindow) || [...progressWindows.values()].some(shown);
      const modest = resolveModestMode(settings.get().modestMode, modestHardware);
      progress.setMode(batchModeFor({ visible, modest }));
    };

    settings.onChange((next, changed) => {
      emit('settings:changed', next);
      if (changed.includes('theme') && mainWindow) {
        mainWindow.setBackgroundColor(windowBackground[resolveTheme(next.theme)]);
      }
      if (changed.includes('modestMode')) updateBatchMode();
    });

    // Tâches (§6) : processus orphelins d'un arrêt brutal arrêtés, tâches interrompues retrouvées.
    const registry = new ProcessRegistry(
      join(paths.userData, 'processes.json'),
      log.child('process'),
    );
    void registry
      .cleanupOrphans()
      .catch((error: unknown) => log.warn('Nettoyage des processus orphelins impossible', error));
    const runner = new ProcessRunner(registry);

    // Licences (§10.4) : jeton signé vérifié hors ligne, droits de l'offre appliqués par les modules.
    // Hors paquet (développement, tests) : serveur, clé publique et horloge remplaçables.
    const dev = !app.isPackaged;
    const apiUrl = (dev && process.env.APP_API_URL) || brand.urls.api;
    const clockOffset = dev ? Number(process.env.APP_CLOCK_OFFSET_DAYS ?? 0) * 86_400_000 : 0;
    const license: LicenseService = new LicenseService({
      client: new LicenseClient(new URL(apiUrl).hostname.endsWith('.invalid') ? undefined : apiUrl),
      publicKey: (dev && process.env.APP_LICENSE_PUBLIC_KEY) || brand.licensePublicKey,
      device: deviceFingerprint(paths.userData),
      appVersion: app.getVersion(),
      file: join(paths.userData, 'license.bin'),
      cipher: {
        // Jeton chiffré par le système (DPAPI sous Windows, trousseau sous Linux) quand il le peut.
        encrypt: (text) =>
          safeStorage.isEncryptionAvailable()
            ? safeStorage.encryptString(text)
            : Buffer.from(text, 'utf8'),
        decrypt: (data) =>
          safeStorage.isEncryptionAvailable()
            ? safeStorage.decryptString(data)
            : data.toString('utf8'),
      },
      monthlyUsage: (): number => entitlementService.monthlyConversions(),
      onChange: (state) => emit('license:state', state),
      logger: log.child('license'),
      now: () => Date.now() + clockOffset,
    });
    licenseService = license;
    const entitlementService: EntitlementService = new EntitlementService(
      database,
      () => license.entitlements(),
      (): void => {
        license.publish();
      },
      () => new Date(Date.now() + clockOffset),
    );
    void license
      .start()
      .then(() => license.publish())
      .catch((error: unknown) => log.warn('Licence non chargée', error));
    // Extension navigateur (§12) : serveur local sur 127.0.0.1, code d'association.
    // Hors paquet (tests) : port remplaçable par APP_EXTENSION_PORT.
    let pendingLink: IncomingLink | null = null;
    const bridge: ExtensionBridge = new ExtensionBridge({
      port: (dev && Number(process.env.APP_EXTENSION_PORT)) || EXTENSION_PORT,
      codeFile: join(paths.userData, 'extension-token'),
      appVersion: app.getVersion(),
      appId: brand.appId,
      onLink: (link) => {
        // Gardé jusqu'à ce que l'interface le prenne (lien reçu pendant son chargement).
        pendingLink = link;
        emit('extension:incoming', link);
        bringToFront();
      },
      onChange: (state) => emit('extension:state', state),
      // Bouton sur les vidéos : qualités proposées, puis tâche et fenêtre de progression.
      onAnalyze: async (url, referer): Promise<QuickOptions> => {
        if (url.startsWith('magnet:')) return { kind: 'open', title: url };
        if (incomingTarget(url) === 'downloads')
          return { kind: 'file', name: fileNameFromUrl(url) ?? url };
        const analysis = await media.analyze(url, referer);
        if (analysis.kind === 'playlist') return { kind: 'open', title: analysis.title };
        return {
          kind: 'video',
          title: analysis.title,
          site: analysis.site,
          duration: analysis.duration,
          video: analysis.video.map(({ height, size, ext }) => ({ height, size, ext })),
          audio: analysis.audio,
        };
      },
      onDownload: async ({ url, title, referer, choice }) => {
        const current = settings.get();
        const dirFor = (category: DownloadCategory) =>
          current.categoryDirs[category] ?? current.downloadDir ?? downloads.defaultDir();
        const { jobIds } =
          choice.kind === 'file'
            ? await downloads.add({
                urls: [url],
                dir: dirFor(categoryOf(fileNameFromUrl(url) ?? '')),
                segments: current.segments,
                ...(referer ? { referer } : {}),
              })
            : await media.add({
                items: [{ url, title: title ?? url, ...(referer ? { referer } : {}) }],
                dir: dirFor(choice.kind === 'audio' ? 'audio' : 'video'),
                choice,
              });
        const jobId = jobIds[0];
        if (!jobId) throw new AppError('INTERNAL', 'Téléchargement non créé.');
        openProgressWindow(jobId);
        return { jobId };
      },
      logger: log.child('extension'),
    });
    function openProgressWindow(jobId: string): void {
      const existing = progressWindows.get(jobId);
      if (existing && !existing.isDestroyed()) {
        existing.show();
        existing.focus();
        return;
      }
      const window = createProgressWindow({
        ui,
        preload: join(__dirname, 'preload.cjs'),
        theme: resolveTheme(settings.get().theme),
        logger: log.child('window'),
        jobId,
      });
      progressWindows.set(jobId, window);
      window.on('show', updateBatchMode);
      window.on('hide', updateBatchMode);
      window.on('minimize', updateBatchMode);
      window.on('restore', updateBatchMode);
      window.on('closed', () => {
        progressWindows.delete(jobId);
        updateBatchMode();
      });
    }
    extensionBridge = bridge;
    void bridge.start();
    const extension = {
      bridge,
      takePending: (): IncomingLink | null => {
        const link = pendingLink;
        pendingLink = null;
        return link;
      },
      folder: (browser: 'chromium' | 'firefox') =>
        app.isPackaged
          ? join(process.resourcesPath, 'browser-extension', browser)
          : join(__dirname, '..', '..', '..', 'frontend', 'browser-extension', 'dist', browser),
      openFolder: (path: string) => shell.openPath(path),
    };
    /** Commande PRO : page de paiement du prestataire ouverte dans le navigateur. */
    const checkout = async (email: string) => {
      const response = await license.client().post('/checkout', { email });
      const { paymentUrl } = checkoutResponseSchema.parse(response);
      const protocol = new URL(paymentUrl).protocol;
      if (protocol !== 'https:' && !(dev && protocol === 'http:')) {
        throw new Error('Adresse de paiement refusée');
      }
      await shell.openExternal(paymentUrl);
    };
    // Économie de données (§7.8) : octets reçus par les tâches réseau en cours.
    const usage = new DataUsage(database, () => dataSaver?.onData());
    const countedJobs = new Set<string>();
    const isNetworkModule = (module: string) =>
      (networkModules as readonly string[]).includes(module);
    const queue = new JobQueue({
      repository: new JobRepository(database),
      onStatus: (job) => {
        if (job.status === 'running' && isNetworkModule(job.module)) countedJobs.add(job.id);
        else if (countedJobs.delete(job.id)) usage.forget(job.id);
        emit('jobs:status', { job });
      },
      onProgress: (jobId, value) => {
        if (countedJobs.has(jobId)) usage.observe(jobId, value);
        progress.push(jobId, value);
      },
      onRemoved: (jobId) => {
        progress.forget(jobId);
        emit('jobs:removed', { jobId });
      },
      logger: log.child('jobs'),
    });
    jobQueue = queue;
    if (!app.isPackaged) queue.register('test', createTestCounterExecutor(runner));

    /** Limite de vitesse effective : en connexion mesurée, la plus basse des deux limites (§7.8). */
    const effectiveSpeedLimit = () => {
      const current = settings.get();
      const metered = current.meteredConnection ? current.meteredSpeedLimit : 0;
      const limits = [current.speedLimit, metered].filter((value) => value > 0);
      return limits.length > 0 ? Math.min(...limits) : 0;
    };

    // Téléchargements (§7.1) : démon aria2 embarqué, lancé une fois au démarrage.
    const aria2Path = join(
      app.isPackaged
        ? join(process.resourcesPath, 'bin')
        : join(__dirname, '..', 'resources', 'bin', `${process.platform}-${process.arch}`),
      process.platform === 'win32' ? 'aria2c.exe' : 'aria2c',
    );
    const daemon = new Aria2Daemon({
      aria2Path,
      registry,
      logger: log.child('aria2'),
      extraArgs: () => [`--max-overall-download-limit=${effectiveSpeedLimit()}`],
    });
    aria2 = daemon;
    const system = createSystemApi({
      getWindow: () => mainWindow,
      language: () => settings.get().language,
    });
    const files = new JobFiles(queue, system);
    const downloads = new DownloadsService({
      daemon,
      queue,
      settings,
      system,
      torrentsDir: join(paths.userData, 'torrents'),
      entitlements: entitlementService,
      logger: log.child('downloads'),
    });
    settings.onChange((_next, changed) => {
      const keys = ['speedLimit', 'meteredConnection', 'meteredSpeedLimit'] as const;
      if (!keys.some((key) => changed.includes(key))) return;
      downloads
        .applySpeedLimit(effectiveSpeedLimit())
        .catch((error: unknown) => log.warn('Limite de vitesse non appliquée', error));
    });
    queue.register('downloads', downloads.executor);
    daemon.start();

    const installBytes = new Map<string, number>();
    const binaries = startBinaryManager({
      binDir: paths.bin,
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      logger: log.child('binaries'),
      onState: (name, state) => {
        // Installation d'un outil : data comptée (§7.8).
        if (state.status === 'downloading') {
          const before = installBytes.get(name) ?? state.bytesDone;
          if (state.bytesDone > before) usage.add(state.bytesDone - before);
          installBytes.set(name, state.bytesDone);
        } else installBytes.delete(name);
        emit('binaries:state', { name, state });
      },
      onChecked: (manager) => updateYtDlp(manager),
    });
    binaries.then(
      (manager) => (binaryManager = manager),
      (error: unknown) => log.error('BinaryManager indisponible', error),
    );

    // Médias (§7.2) : yt-dlp et FFmpeg installés à la demande, flux HTTP confiés à aria2.
    const media = new MediaService({
      queue,
      settings,
      runner,
      binaries,
      aria2Path,
      cacheDir: join(paths.cache, 'yt-dlp'),
      workDir: join(paths.userData, 'media'),
      system,
      speedLimit: effectiveSpeedLimit,
      entitlements: entitlementService,
      logger: log.child('media'),
    });
    queue.register('media', media.executor);

    /**
     * Les sites changent souvent : une version plus récente de yt-dlp (manifeste consulté au plus
     * une fois par 24 h) est installée sans attendre, mais jamais pendant un téléchargement ni
     * sur une connexion mesurée.
     */
    function updateYtDlp(manager: BinaryManager): void {
      if (manager.state('yt-dlp').status !== 'update-available' || manager.isInstalling('yt-dlp')) {
        return;
      }
      if (queue.list('media').some((job) => job.status === 'running')) return;
      // Connexion mesurée : jamais de mise à jour automatique (§7.2, §7.8).
      if (settings.get().meteredConnection) return;
      log.info('Mise à jour de yt-dlp', manager.state('yt-dlp'));
      manager
        .install('yt-dlp')
        .catch((error: unknown) => log.warn('Mise à jour de yt-dlp impossible', error));
    }

    // Conversion (§7.3) : FFmpeg, fichiers désignés par l'utilisateur uniquement.
    const grants = new GrantedFiles();
    const converter = new ConverterService({
      queue,
      settings,
      runner,
      binaries,
      grants,
      isModest: () => resolveModestMode(settings.get().modestMode, modestHardware),
      entitlements: entitlementService,
      system,
      logger: log.child('converter'),
    });
    queue.register('converter', converter.executor);

    // Découpage (§7.4) : fichiers lus par le lecteur via `<id>-media://` (adresses opaques).
    const mediaRegistry = new MediaRegistry();
    handleMediaProtocol(mediaRegistry, log.child('media-protocol'));
    const trimmer = new TrimmerService({
      queue,
      settings,
      runner,
      binaries,
      grants,
      registry: mediaRegistry,
      cacheDir: join(paths.cache, 'trimmer'),
      isModest: () => resolveModestMode(settings.get().modestMode, modestHardware),
      entitlements: entitlementService,
      system,
      logger: log.child('trimmer'),
    });
    queue.register('trimmer', trimmer.executor);
    const pickMedia = async (multiple: boolean) => {
      const picked = await system.pickMediaFiles(multiple);
      grants.grant(picked);
      return { paths: picked };
    };

    // Fichiers déposés sur une zone de l'interface : chemins lus par le preload (§4.2).
    ipcMain.on(DROP_CHANNEL, (event, payload: unknown) => {
      if (!isUiUrl(ui, event.senderFrame?.url ?? '')) return;
      const parsed = droppedFilesSchema.safeParse(payload);
      if (!parsed.success) return;
      void grants.grantDropped(parsed.data.paths).then((paths) => {
        if (paths.length > 0) emit('files:dropped', { target: parsed.data.target, paths });
      });
    });

    // Détection réseau (§7.9) : la requête HTTP n'est envoyée que si des tâches réseau attendent
    // ou si le réseau est déjà dégradé ; au repos, seul l'état du système est lu.
    const probeUrl =
      (!app.isPackaged && process.env.APP_NETWORK_PROBE_URL) || brand.urls.binariesManifest;
    const monitor = new NetworkMonitor({
      probe: async () => {
        if (!net.isOnline()) return false;
        if (monitor.state === 'online' && !queue.hasNetworkWork()) return true;
        const { hostname } = new URL(probeUrl);
        if (!isIP(hostname) && hostname !== 'localhost') await lookup(hostname);
        const response = await fetch(probeUrl, {
          method: 'HEAD',
          signal: AbortSignal.timeout(5000),
          cache: 'no-store',
        });
        return response.status < 500;
      },
      onChange: (state) => {
        log.info(`Réseau : ${state}`);
        emit('network:state', { state });
        queue.setHold('offline', state === 'offline');
        if (state !== 'offline') retryNetworkFailures();
        saver.evaluate();
      },
    });
    networkMonitor = monitor;
    /** Retour du réseau : nouvel essai des tâches Médias en échec réseau récentes (10 min). */
    function retryNetworkFailures(): void {
      const since = Date.now() - 10 * 60 * 1000;
      for (const job of queue.list('media')) {
        if (
          job.status === 'failed' &&
          job.error?.code === 'NETWORK' &&
          (job.finishedAt ?? 0) > since
        ) {
          queue.retry(job.id);
        }
      }
    }
    const saver = new DataSaverService({
      usage,
      settings,
      queue,
      network: () => monitor.state,
      onState: (state) => emit('datasaver:usage', state),
      onAlert: (used, bytes) => {
        emit('datasaver:alert', { used, bytes });
        system.notifyBudget(used, bytes);
      },
      logger: log.child('datasaver'),
    });
    dataSaver = saver;
    settings.onChange((_next, changed) => {
      const keys = [
        'budgetPeriod',
        'budgetBytes',
        'budgetOverride',
        'offPeakEnabled',
        'offPeakStart',
        'offPeakEnd',
      ] as const;
      if (keys.some((key) => changed.includes(key))) saver.evaluate();
    });
    powerMonitor.on('resume', () => {
      monitor.checkNow();
      saver.evaluate();
    });
    saver.start();
    monitor.start();

    queue.start({ resumeInterrupted: settings.get().resumeUnfinishedJobs });

    const router = createRouter({
      handlers: createHandlers({
        settings,
        getWindow: () => mainWindow,
        app: { version: app.getVersion(), platform: process.platform, arch: process.arch },
        modestHardware,
        binaries,
        jobs: queue,
        files,
        downloads,
        media,
        converter,
        trimmer,
        pickMedia,
        dataSaver: saver,
        license,
        checkout,
        extension,
        isPackaged: app.isPackaged,
      }),
      isTrustedSender: (url) => isUiUrl(ui, url),
      logger: log.child('ipc'),
    });
    for (const channel of Object.keys(ipcContract)) {
      ipcMain.handle(`${INVOKE_PREFIX}${channel}`, (event, input: unknown) =>
        router.dispatch(channel, input, event.senderFrame?.url),
      );
    }

    const window = createMainWindow({
      ui,
      preload: join(__dirname, 'preload.cjs'),
      theme: resolveTheme(settings.get().theme),
      logger: log.child('window'),
    });
    mainWindow = window;

    window.once('ready-to-show', () => {
      window.show();
      log.info(`Interface affichée en ${Math.round(performance.now() - startedAt)} ms`);
    });

    const sendWindowState = () => emit('window:state', { maximized: window.isMaximized() });
    window.on('maximize', sendWindowState);
    window.on('unmaximize', sendWindowState);
    window.on('show', updateBatchMode);
    window.on('hide', updateBatchMode);
    window.on('minimize', updateBatchMode);
    window.on('restore', updateBatchMode);
    window.on('closed', () => {
      progress.dispose();
      mainWindow = undefined;
    });
    updateBatchMode();
  });
}

main();
