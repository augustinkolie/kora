import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export const appDir = join(__dirname, '..', '..');

/** Environnement de lancement : dossier de données isolé, UI construite, jamais ELECTRON_RUN_AS_NODE. */
export function launchEnv(
  userData: string,
  extra: Record<string, string> = {},
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  }
  return { ...env, APP_USER_DATA_DIR: userData, APP_UI_URL: '', ...extra };
}

export async function launchApp(
  userData: string,
  extra: Record<string, string> = {},
): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    // Une fenêtre recouverte par une autre (bureau de l'utilisateur pendant les tests) voit ses
    // images ralenties à 1 par seconde par Windows (de même en arrière-plan) : mesures de
    // fluidité faussées.
    args: [
      appDir,
      '--disable-features=CalculateNativeWinOcclusion',
      '--disable-backgrounding-occluded-windows',
      // Fenêtre passée en arrière-plan : ni rendu ni minuteurs ralentis.
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
    ],
    env: launchEnv(userData, extra),
  });
  const page = await app.firstWindow();
  await page.getByRole('navigation').waitFor();
  return { app, page };
}

/**
 * Arrêt brutal de toute l'application, comme une coupure de courant : processus principal,
 * processus annexes et outils lancés (aria2…) tués d'un coup, sans aucun nettoyage.
 */
export async function powerCut(app: ElectronApplication): Promise<void> {
  const pid = app.process().pid;
  if (pid === undefined) return;
  const exited = new Promise((resolve) => app.process().once('exit', resolve));
  if (process.platform === 'win32') {
    execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    process.kill(pid, 'SIGKILL');
  }
  await exited;
  await new Promise((resolve) => setTimeout(resolve, 500));
}

/** Appel IPC depuis la page (préparation d'un test : réglages, ajout en masse). */
export function bridgeInvoke<T>(page: Page, channel: string, input?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, payload]) => {
      const bridge = (
        window as unknown as {
          bridge: {
            invoke: (
              c: string,
              i?: unknown,
            ) => Promise<{ ok: boolean; data?: unknown; error?: unknown }>;
          };
        }
      ).bridge;
      const result = await bridge.invoke(name as string, payload);
      if (!result.ok) throw new Error(JSON.stringify(result.error));
      return result.data;
    },
    [channel, input] as const,
  ) as Promise<T>;
}
