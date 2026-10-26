import type Database from 'better-sqlite3';

export interface Migration {
  /** Numéro croissant et contigu à partir de 1. Une migration publiée n'est jamais modifiée. */
  version: number;
  name: string;
  up: (db: Database.Database) => void;
}

export const migrations: readonly Migration[] = [
  {
    version: 1,
    name: 'réglages',
    up: (db) => {
      db.exec(`
        CREATE TABLE settings (
          key        TEXT PRIMARY KEY,
          value      TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        ) STRICT;
      `);
    },
  },
  {
    version: 2,
    name: 'tâches',
    up: (db) => {
      db.exec(`
        CREATE TABLE jobs (
          id          TEXT PRIMARY KEY,
          module      TEXT NOT NULL,
          status      TEXT NOT NULL,
          priority    INTEGER NOT NULL DEFAULT 0,
          title       TEXT NOT NULL,
          input       TEXT NOT NULL,
          output      TEXT,
          progress    TEXT,
          error       TEXT,
          -- 1 : tâche en cours lors d'un arrêt brutal, à reprendre si l'option est active.
          interrupted INTEGER NOT NULL DEFAULT 0,
          created_at  INTEGER NOT NULL,
          started_at  INTEGER,
          finished_at INTEGER,
          updated_at  INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX jobs_status ON jobs (status);
        CREATE INDEX jobs_module ON jobs (module, created_at);
      `);
    },
  },
  {
    version: 3,
    name: 'index de planification des tâches',
    up: (db) => {
      db.exec(`CREATE INDEX jobs_queue ON jobs (module, status, priority DESC, created_at, id);`);
    },
  },
  {
    version: 4,
    name: 'économie de données',
    up: (db) => {
      db.exec(`
        -- 1 : « Plus tard », ne démarre que dans la plage d'heures creuses (§7.8).
        ALTER TABLE jobs ADD COLUMN later INTEGER NOT NULL DEFAULT 0;
        -- Octets reçus par jour local (AAAA-MM-JJ).
        CREATE TABLE data_usage (
          day   TEXT PRIMARY KEY,
          bytes INTEGER NOT NULL
        ) STRICT;
      `);
    },
  },
  {
    version: 5,
    name: 'compteurs mensuels des droits',
    up: (db) => {
      db.exec(`
        -- Conversions et découpes du mois (offre Gratuit, §10.1).
        CREATE TABLE monthly_usage (
          month TEXT NOT NULL,
          kind  TEXT NOT NULL,
          count INTEGER NOT NULL,
          PRIMARY KEY (month, kind)
        ) STRICT;
      `);
    },
  },
];
