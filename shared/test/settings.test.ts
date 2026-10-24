import { describe, expect, it } from 'vitest';
import { defaultSettings, settingsSchema } from '../src/settings';

describe('réglages', () => {
  it('valeurs par défaut : thème automatique, français', () => {
    expect(defaultSettings.theme).toBe('system');
    expect(defaultSettings.language).toBe('fr');
    expect(defaultSettings.modestMode).toBe('auto');
  });

  it('complète un objet partiel avec les valeurs par défaut', () => {
    expect(settingsSchema.parse({ theme: 'light' })).toEqual({
      ...defaultSettings,
      theme: 'light',
    });
  });
});
