import { defaultSettings } from '@app/shared';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, type Db } from '../src/core/db';
import { SettingsService } from '../src/core/settings';

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'settings-test-'));
  db = openDatabase(join(dir, 'test.db'));
});

afterEach(() => {
  if (db.open) db.close();
  rmSync(dir, { recursive: true, force: true });
});

function reopen(): SettingsService {
  db.close();
  db = openDatabase(join(dir, 'test.db'));
  return new SettingsService(db);
}

describe('SettingsService', () => {
  it('démarre avec les valeurs par défaut', () => {
    expect(new SettingsService(db).get()).toEqual(defaultSettings);
  });

  it('persiste les modifications après redémarrage', () => {
    new SettingsService(db).set({ theme: 'light', navRailCollapsed: true });
    expect(reopen().get()).toEqual({ ...defaultSettings, theme: 'light', navRailCollapsed: true });
  });

  it('notifie uniquement les clés réellement modifiées', () => {
    const service = new SettingsService(db);
    const listener = vi.fn();
    service.onChange(listener);
    service.set({ theme: 'system' });
    expect(listener).not.toHaveBeenCalled();
    service.set({ theme: 'dark', language: 'fr' });
    expect(listener).toHaveBeenCalledWith({ ...defaultSettings, theme: 'dark' }, ['theme']);
  });

  it('une valeur stockée invalide revient à sa valeur par défaut sans toucher aux autres', () => {
    new SettingsService(db).set({ theme: 'light', language: 'en' });
    db.prepare("UPDATE settings SET value = '\"violet\"' WHERE key = 'theme'").run();
    db.prepare("INSERT INTO settings VALUES ('obsolete', '1', 0)").run();
    db.prepare("UPDATE settings SET value = '{cassé' WHERE key = 'language'").run();
    const service = reopen();
    expect(service.get().theme).toBe(defaultSettings.theme);
    expect(service.get().language).toBe(defaultSettings.language);
  });

  it('le désabonnement arrête les notifications', () => {
    const service = new SettingsService(db);
    const listener = vi.fn();
    const off = service.onChange(listener);
    off();
    service.set({ theme: 'dark' });
    expect(listener).not.toHaveBeenCalled();
  });
});
