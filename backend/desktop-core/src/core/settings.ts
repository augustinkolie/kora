import {
  defaultSettings,
  settingsSchema,
  settingsShape,
  type SettingKey,
  type Settings,
  type SettingsPatch,
} from '@app/shared';
import type { Db } from './db';
import type { Logger } from './logger';

type Listener = (settings: Settings, changed: SettingKey[]) => void;

/**
 * Réglages typés, persistés dans SQLite (une ligne par clé, valeur JSON).
 * Une valeur stockée invalide revient à sa valeur par défaut sans affecter les autres.
 */
export class SettingsService {
  private current: Settings;
  private readonly listeners = new Set<Listener>();

  constructor(
    private readonly db: Db,
    private readonly logger?: Logger,
  ) {
    this.current = this.load();
  }

  get(): Settings {
    return { ...this.current };
  }

  /** Applique une modification déjà validée par le contrat IPC ; n'écrit que les clés modifiées. */
  set(patch: SettingsPatch): Settings {
    const next: Settings = { ...this.current, ...patch };
    const changed = (Object.keys(patch) as SettingKey[]).filter(
      (key) => patch[key] !== undefined && next[key] !== this.current[key],
    );
    if (changed.length === 0) return this.get();

    const upsert = this.db.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    );
    const now = Date.now();
    this.db.transaction(() => {
      for (const key of changed) upsert.run(key, JSON.stringify(next[key]), now);
    })();

    this.current = next;
    this.logger?.info(
      'Réglages modifiés',
      Object.fromEntries(changed.map((key) => [key, next[key]])),
    );
    for (const listener of this.listeners) listener(this.get(), changed);
    return this.get();
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private load(): Settings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as Array<{
      key: string;
      value: string;
    }>;
    const loaded: Record<string, unknown> = { ...defaultSettings };
    for (const { key, value } of rows) {
      if (!Object.hasOwn(settingsShape, key)) continue;
      const schema = settingsShape[key as SettingKey];
      let parsed: unknown;
      try {
        parsed = JSON.parse(value);
      } catch {
        parsed = undefined;
      }
      const result = schema.safeParse(parsed);
      if (result.success) loaded[key] = result.data;
      else this.logger?.warn(`Réglage « ${key} » invalide, valeur par défaut utilisée`, { value });
    }
    // Chaque valeur a déjà été validée individuellement : ce parse ne peut pas échouer.
    return settingsSchema.parse(loaded);
  }
}
