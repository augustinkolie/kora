import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ BrowserWindow: vi.fn(), shell: { openExternal: vi.fn() } }));

const { isUiUrl } = await import('../src/window');

describe('isUiUrl', () => {
  it('développement : uniquement le serveur Vite', () => {
    const ui = { kind: 'url', url: 'http://localhost:5173' } as const;
    expect(isUiUrl(ui, 'http://localhost:5173/#/downloads')).toBe(true);
    expect(isUiUrl(ui, 'http://localhost:51730/')).toBe(false);
    expect(isUiUrl(ui, 'http://localhost:5173.evil.invalid/')).toBe(false);
    expect(isUiUrl(ui, undefined)).toBe(false);
  });

  it('production : uniquement le dossier de l’UI construite', () => {
    const path = join(process.cwd(), 'resources', 'ui', 'index.html');
    const ui = { kind: 'file', path } as const;
    expect(isUiUrl(ui, `${pathToFileURL(path).href}#/settings`)).toBe(true);
    expect(isUiUrl(ui, pathToFileURL(join(process.cwd(), 'resources', 'autre.html')).href)).toBe(
      false,
    );
    expect(
      isUiUrl(ui, pathToFileURL(join(process.cwd(), 'resources', 'ui-evil', 'x.html')).href),
    ).toBe(false);
  });
});
