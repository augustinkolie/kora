import {
  brand,
  ipcContract,
  windowBackground,
  type ResolvedTheme,
  type ThemePreference,
} from '@app/shared';
import { app, ipcMain, nativeTheme, session, type BrowserWindow } from 'electron';
import { totalmem, cpus } from 'node:os';
import { join } from 'node:path';
import { Aria2Daemon } from './core/aria2/daemon';
import { startBinaryManager } from './core/binaries';
import type { BinaryManager } from './core/binaries/manager';
import { openDatabase, type Db } from './core/db';
import { DownloadsService } from './core/downloads/service';
import { ProcessRegistry } from './core/jobs/process-registry';
import { ProcessRunner } from './core/jobs/process-runner';
import { JobQueue } from './core/jobs/queue';
import { JobRepository } from './core/jobs/repository';
import { createTestCounterExecutor } from './core/jobs/test-counter';
import { createLogger, type Logger } from './core/logger';
import { resolvePaths } from './core/paths';
import { SettingsService } from './core/settings';
import { isModestHardware, resolveModestMode } from './core/system';
import { batchModeFor, createEventEmitter, ProgressBatcher } from './ipc/events';
import { createHandlers } from './ipc/handlers';
import { createRouter, EVENT_PREFIX, INVOKE_PREFIX } from './ipc/router';
import { createSystemApi } from './system-api';
import { createMainWindow, isUiUrl, type UiSource } from './window';

const startedAt = performance.now();

app.setName(brand.productName);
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
  let logger: Logger | undefined;

  process.on('uncaughtException', (error) => logger?.error('Exception non interceptée', error));
  process.on('unhandledRejection', (reason) =>
    logger?.error('Promesse rejetée non interceptée', reason),
  );

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.on('window-all-closed', () => app.quit());

  app.on('will-quit', () => {
    // Les téléchargements et tâches interrompus reprendront au prochain lancement.
    jobQueue?.shutdown();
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

    const emit = createEventEmitter((event, payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(`${EVENT_PREFIX}${event}`, payload);
      }
    }, log.child('events'));
    const progress = new ProgressBatcher((batch) => emit('jobs:progress', batch));

    const updateBatchMode = () => {
      const visible = Boolean(mainWindow?.isVisible() && !mainWindow.isMinimized());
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
    const queue = new JobQueue({
      repository: new JobRepository(database),
      onStatus: (job) => emit('jobs:status', { job }),
      onProgress: (jobId, value) => progress.push(jobId, value),
      onRemoved: (jobId) => {
        progress.forget(jobId);
        emit('jobs:removed', { jobId });
      },
      logger: log.child('jobs'),
    });
    jobQueue = queue;
    if (!app.isPackaged) queue.register('test', createTestCounterExecutor(runner));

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
      extraArgs: () => [`--max-overall-download-limit=${settings.get().speedLimit}`],
    });
    aria2 = daemon;
    const downloads = new DownloadsService({
      daemon,
      queue,
      settings,
      system: createSystemApi({
        getWindow: () => mainWindow,
        language: () => settings.get().language,
      }),
      torrentsDir: join(paths.userData, 'torrents'),
      logger: log.child('downloads'),
    });
    settings.onChange((next, changed) => {
      if (!changed.includes('speedLimit')) return;
      downloads
        .applySpeedLimit(next.speedLimit)
        .catch((error: unknown) => log.warn('Limite de vitesse non appliquée', error));
    });
    queue.register('downloads', downloads.executor);
    daemon.start();

    queue.start({ resumeInterrupted: settings.get().resumeUnfinishedJobs });

    const binaries = startBinaryManager({
      binDir: paths.bin,
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      logger: log.child('binaries'),
      onState: (name, state) => emit('binaries:state', { name, state }),
    });
    binaries.then(
      (manager) => (binaryManager = manager),
      (error: unknown) => log.error('BinaryManager indisponible', error),
    );

    const router = createRouter({
      handlers: createHandlers({
        settings,
        getWindow: () => mainWindow,
        app: { version: app.getVersion(), platform: process.platform, arch: process.arch },
        modestHardware,
        binaries,
        jobs: queue,
        downloads,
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
