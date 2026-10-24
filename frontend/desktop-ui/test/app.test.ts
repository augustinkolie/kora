import { describe, expect, it } from 'vitest';
import { invokeRaw, subscribe } from '../src/api/bridge';
import { resolveTheme } from '../src/app/useApplyPreferences';

describe('thème', () => {
  it('automatique suit le système, sinon le choix de l’utilisateur', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});

describe('client IPC hors d’Electron', () => {
  it('renvoie une erreur explicite au lieu de planter', async () => {
    const result = await invokeRaw('settings:get');
    expect(result).toMatchObject({ ok: false, error: { code: 'INTERNAL' } });
  });

  it('l’abonnement est sans effet et désabonnable', () => {
    const off = subscribe('settings:changed', () => {});
    expect(() => off()).not.toThrow();
  });
});
