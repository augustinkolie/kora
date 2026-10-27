import { defaultSettings } from '@app/shared';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../src/core/errors';
import { createRouter, type IpcHandlers } from '../src/ipc/router';

const TRUSTED = 'http://localhost:5173/';

function makeHandlers(overrides: Partial<IpcHandlers> = {}): IpcHandlers {
  return {
    'app:info': () => ({
      productName: 'X',
      version: '1.0.0',
      platform: 'win32',
      arch: 'x64',
      modestMode: false,
      modestHardware: false,
    }),
    'settings:get': () => defaultSettings,
    'settings:set': (patch) => ({ ...defaultSettings, ...patch }),
    'window:minimize': () => undefined,
    'window:toggle-maximize': () => undefined,
    'window:close': () => undefined,
    'window:get-state': () => ({ maximized: false }),
    'binaries:status': () => ({
      aria2: { status: 'ready', version: '1.37.0' },
      ffmpeg: { status: 'absent', size: 1 },
      'yt-dlp': { status: 'absent', size: 1 },
      whisper: { status: 'unsupported' },
    }),
    'binaries:install': () => undefined,
    'binaries:cancel': () => undefined,
    'jobs:list': () => [],
    'jobs:pause': () => undefined,
    'jobs:resume': () => undefined,
    'jobs:cancel': () => undefined,
    'jobs:retry': () => undefined,
    'jobs:remove': () => undefined,
    'jobs:set-later': () => undefined,
    'extension:state': () => {
      throw new AppError('INTERNAL', 'x');
    },
    'extension:new-code': () => {
      throw new AppError('INTERNAL', 'x');
    },
    'extension:open-folder': () => undefined,
    'extension:take-pending': () => null,
    'license:state': () => {
      throw new AppError('INTERNAL', 'x');
    },
    'license:activate': () => {
      throw new AppError('INTERNAL', 'x');
    },
    'license:deactivate': () => {
      throw new AppError('INTERNAL', 'x');
    },
    'license:checkout': () => undefined,
    'license:recover-request': () => undefined,
    'license:recover-verify': () => {
      throw new AppError('INTERNAL', 'x');
    },
    'datasaver:state': () => {
      throw new AppError('INTERNAL', 'x');
    },
    'datasaver:continue': () => {
      throw new AppError('INTERNAL', 'x');
    },
    'jobs:open-file': () => undefined,
    'jobs:open-folder': () => undefined,
    'jobs:copy-link': () => undefined,
    'jobs:delete': () => undefined,
    'downloads:add': () => ({ jobIds: [] }),
    'downloads:default-dir': () => ({ path: 'D:/Téléchargements' }),
    'downloads:pick-directory': () => ({ path: null }),
    'downloads:pick-torrent': () => null,
    'downloads:inspect-magnet': () => ({ inspectionId: 'x', name: 'x', totalSize: 0, files: [] }),
    'downloads:cancel-inspection': () => undefined,
    'downloads:add-torrent': () => ({ jobId: 'x' }),
    'media:analyze': () => ({
      kind: 'playlist',
      url: 'https://exemple.invalid/p',
      title: 'x',
      site: 'x',
      entries: [],
      truncated: false,
    }),
    'media:cancel-analysis': () => undefined,
    'media:browsers': () => ({ browsers: [] }),
    'media:add': () => ({ jobIds: [] }),
    'files:pick-media': () => ({ paths: [] }),
    'trimmer:open': () => {
      throw new AppError('NOT_FOUND', 'x');
    },
    'trimmer:thumbnails': () => ({ thumbnails: [] }),
    'trimmer:waveform': () => ({ peaks: [] }),
    'trimmer:add': () => ({ jobId: 'x' }),
    'converter:inspect': () => [],
    'converter:add': () => ({ jobIds: [] }),
    'dev:create-test-job': () => {
      throw new AppError('PERMISSION', 'Réservé au développement.');
    },
    ...overrides,
  };
}

function makeRouter(overrides: Partial<IpcHandlers> = {}) {
  return createRouter({
    handlers: makeHandlers(overrides),
    isTrustedSender: (url) => url?.startsWith(TRUSTED) ?? false,
  });
}

describe('routeur IPC', () => {
  it('renvoie { ok: true, data } pour un appel valide', async () => {
    const result = await makeRouter().dispatch('settings:set', { theme: 'dark' }, TRUSTED);
    expect(result).toEqual({ ok: true, data: { ...defaultSettings, theme: 'dark' } });
  });

  it('refuse un émetteur qui n’est pas l’UI', async () => {
    const handler = vi.fn(() => defaultSettings);
    const router = makeRouter({ 'settings:get': handler });
    const result = await router.dispatch('settings:get', undefined, 'https://exemple.invalid/');
    expect(result).toMatchObject({ ok: false, error: { code: 'PERMISSION' } });
    expect(handler).not.toHaveBeenCalled();
  });

  it('refuse un canal inconnu, y compris les clés héritées d’Object', async () => {
    for (const channel of ['nope:nope', 'toString', '__proto__']) {
      const result = await makeRouter().dispatch(channel, undefined, TRUSTED);
      expect(result).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    }
  });

  it('valide l’entrée avant d’appeler le handler', async () => {
    const handler = vi.fn();
    const router = makeRouter({ 'settings:set': handler });
    const result = await router.dispatch('settings:set', { theme: 'rose' }, TRUSTED);
    expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    expect(handler).not.toHaveBeenCalled();
  });

  it('binaries:install refuse un nom de binaire inconnu', async () => {
    const result = await makeRouter().dispatch('binaries:install', { name: 'virus' }, TRUSTED);
    expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
  });

  it('valide la sortie : une réponse hors contrat devient INTERNAL', async () => {
    const router = makeRouter({
      'window:get-state': () => ({ maximized: 'oui' }) as unknown as { maximized: boolean },
    });
    const result = await router.dispatch('window:get-state', undefined, TRUSTED);
    expect(result).toMatchObject({ ok: false, error: { code: 'INTERNAL' } });
  });

  it('transmet le code d’une AppError et masque les autres exceptions', async () => {
    const appError = makeRouter({
      'settings:get': () => {
        throw new AppError('DISK_FULL', 'Le disque est plein.');
      },
    });
    expect(await appError.dispatch('settings:get', undefined, TRUSTED)).toEqual({
      ok: false,
      error: { code: 'DISK_FULL', message: 'Le disque est plein.' },
    });

    const crash = makeRouter({
      'settings:get': () => {
        throw new Error('détail interne');
      },
    });
    const result = await crash.dispatch('settings:get', undefined, TRUSTED);
    expect(result).toMatchObject({ ok: false, error: { code: 'INTERNAL' } });
    expect(JSON.stringify(result)).not.toContain('détail interne');
  });
});
