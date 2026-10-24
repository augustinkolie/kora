import { describe, expect, it } from 'vitest';
import { ipcContract, ipcEvents, isIpcChannel, isIpcEventName } from '../src/ipc/contract';
import { defaultSettings } from '../src/settings';

describe('contrat IPC', () => {
  it('les noms de canaux suivent le format module:action', () => {
    for (const name of [...Object.keys(ipcContract), ...Object.keys(ipcEvents)]) {
      expect(name).toMatch(/^[a-z]+:[a-z-]+$/);
    }
  });

  it('reconnaît uniquement les canaux déclarés', () => {
    expect(isIpcChannel('settings:get')).toBe(true);
    expect(isIpcChannel('toString')).toBe(false);
    expect(isIpcChannel('__proto__')).toBe(false);
    expect(isIpcEventName('jobs:progress')).toBe(true);
    expect(isIpcEventName('settings:get')).toBe(false);
  });

  it('settings:set refuse les clés inconnues et les valeurs invalides', () => {
    const schema = ipcContract['settings:set'].input;
    expect(schema.safeParse({ theme: 'dark' }).success).toBe(true);
    expect(schema.safeParse({ theme: 'blue' }).success).toBe(false);
    expect(schema.safeParse({ unknown: true }).success).toBe(false);
  });

  it('settings:set ne réinjecte aucune valeur par défaut dans le patch', () => {
    expect(ipcContract['settings:set'].input.parse({ theme: 'dark' })).toEqual({ theme: 'dark' });
    expect(ipcContract['settings:set'].input.parse({})).toEqual({});
  });

  it('les canaux sans entrée acceptent undefined', () => {
    expect(ipcContract['settings:get'].input.safeParse(undefined).success).toBe(true);
    expect(ipcContract['settings:get'].output.safeParse(defaultSettings).success).toBe(true);
  });
});
