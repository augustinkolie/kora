import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { killProcessTree, runProcess } from '../src/core/process';

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('killProcessTree', () => {
  it(
    'arrête le processus et ses sous-processus (comme yt-dlp qui lance ffmpeg)',
    { timeout: 20_000 },
    async () => {
      let grandchild = 0;
      const controller = new AbortController();
      // Le processus lance un sous-processus, affiche son PID, puis attend.
      const script = `
      const { spawn } = require('node:child_process');
      const sub = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
      console.log('sub ' + sub.pid);
      setTimeout(() => {}, 60000);
    `;
      const started = Date.now();
      const result = await runProcess(process.execPath, ['-e', script], {
        signal: controller.signal,
        onLine: (line) => {
          const match = /^sub (\d+)$/.exec(line);
          if (match) {
            grandchild = Number(match[1]);
            controller.abort();
          }
        },
      });
      expect(result.aborted).toBe(true);
      expect(Date.now() - started).toBeLessThan(10_000);
      // Laisse au système le temps de terminer l'arbre.
      for (let i = 0; i < 50 && alive(grandchild); i += 1)
        await new Promise((r) => setTimeout(r, 100));
      expect(grandchild).toBeGreaterThan(0);
      expect(alive(grandchild)).toBe(false);
    },
  );

  it('sans effet sur un processus déjà terminé', async () => {
    const child = spawn(process.execPath, ['-e', '0'], { stdio: 'ignore' });
    await new Promise((resolve) => child.once('exit', resolve));
    expect(() => killProcessTree(child)).not.toThrow();
  });
});
