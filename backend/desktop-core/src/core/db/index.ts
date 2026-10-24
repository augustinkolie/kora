import Database from 'better-sqlite3';
import type { Logger } from '../logger';
import { migrations, type Migration } from './migrations';

export type Db = Database.Database;

/**
 * Ouvre la base locale. WAL + `synchronous=NORMAL` : robuste aux coupures de courant (§6),
 * une transaction validée n'est jamais perdue, au pire la dernière est annulée.
 */
export function openDatabase(
  file: string,
  logger?: Logger,
  list: readonly Migration[] = migrations,
): Db {
  const db = new Database(file);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    runMigrations(db, list, logger);
    return db;
  } catch (error) {
    // Sinon le fichier reste verrouillé (Windows) jusqu'à la fin du processus.
    db.close();
    throw error;
  }
}

/**
 * Applique, dans l'ordre et chacune dans sa transaction, les migrations plus récentes que
 * `PRAGMA user_version`. Une migration qui échoue est annulée entièrement.
 */
export function runMigrations(db: Db, list: readonly Migration[], logger?: Logger): number {
  const sorted = [...list].sort((a, b) => a.version - b.version);
  sorted.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new Error(
        `Migrations non contiguës : attendu ${index + 1}, trouvé ${migration.version}`,
      );
    }
  });

  const current = db.pragma('user_version', { simple: true }) as number;
  if (current > sorted.length) {
    throw new Error(
      `Base en version ${current}, plus récente que l'application (${sorted.length}). Mettez l'application à jour.`,
    );
  }

  for (const migration of sorted.slice(current)) {
    db.transaction(() => {
      migration.up(db);
      db.pragma(`user_version = ${migration.version}`);
    })();
    logger?.info(`Migration ${migration.version} appliquée : ${migration.name}`);
  }
  return sorted.length;
}
