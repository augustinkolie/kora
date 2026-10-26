import type { ElectronApplication, Page } from '@playwright/test';

export interface FrameMeasure {
  frames: number;
  /** Image la plus longue (ms). */
  max: number;
  p95: number;
}

/** Une page qui n'affiche plus que quelques images par seconde n'est pas rendue (fenêtre en veille). */
const MIN_FPS = 10;

function measure(page: Page, durationMs: number): Promise<FrameMeasure> {
  return page.evaluate(
    (duration) =>
      new Promise<FrameMeasure>((resolve) => {
        const frames: number[] = [];
        let last = performance.now();
        const started = last;
        const step = (now: number) => {
          frames.push(now - last);
          last = now;
          if (now - started < duration) requestAnimationFrame(step);
          else {
            frames.shift();
            const sorted = [...frames].sort((a, b) => a - b);
            resolve({
              frames: frames.length,
              max: Math.round(sorted.at(-1) ?? 0),
              p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
            });
          }
        };
        requestAnimationFrame(step);
      }),
    durationMs,
  );
}

/**
 * Mesure la durée des images (requestAnimationFrame) pendant `durationMs`, en exécutant `during`
 * en parallèle (défilement, glissement…). Si Windows a suspendu le rendu de la fenêtre (écran
 * éteint, session verrouillée, fenêtre réduite : ~1 image par seconde), la mesure ne dit rien de
 * l'application : la fenêtre est ramenée au premier plan et la mesure recommencée, 3 fois au plus.
 */
export async function measureFrames(
  app: ElectronApplication,
  page: Page,
  durationMs: number,
  during: () => Promise<void> = async () => {},
): Promise<FrameMeasure> {
  for (let attempt = 1; ; attempt += 1) {
    const measuring = measure(page, durationMs);
    await during();
    const result = await measuring;
    if (result.frames >= (durationMs / 1000) * MIN_FPS) return result;
    if (attempt === 3) {
      throw new Error(
        `Rendu suspendu par le système (${result.frames} images en ${durationMs} ms) : écran éteint, session verrouillée ou fenêtre réduite pendant le test.`,
      );
    }
    await app.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) {
        if (window.isMinimized()) window.restore();
        window.show();
        window.moveTop();
        window.focus();
      }
    });
    await page.waitForTimeout(1000);
  }
}
