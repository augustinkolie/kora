import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, runMigrations, type Db } from '../src/core/db';
import { migrations, type Migration } from '../src/core/db/migrations';

let dir: string;
const opened: Db[] = [];

function open(list?: readonly Migration[]): Db {
  const db = openDatabase(join(dir, 'test.db'), undefined, list);
  opened.push(db);
  return db;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'db-test-'));
});

afterEach(() => {
  for (const db of opened.splice(0)) if (db.open) db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('base locale', () => {
  it('active WAL, synchronous=NORMAL et les clés étrangères', () => {
    const db = open();
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(db.pragma('synchronous', { simple: true })).toBe(1);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
  });

  it('applique toutes les migrations et enregistre la version', () => {
    const db = open();
    expect(db.pragma('user_version', { simple: true })).toBe(migrations.length);
    const table = db.prepare("SELECT name FROM sqlite_master WHERE name = 'settings'").get();
    expect(table).toBeTruthy();
  });

  it('ne rejoue pas les migrations déjà appliquées', () => {
    open().close();
    const db = open();
    expect(db.pragma('user_version', { simple: true })).toBe(migrations.length);
  });

  it('annule entièrement une migration qui échoue', () => {
    const broken: Migration[] = [
      ...migrations,
      {
        version: migrations.length + 1,
        name: 'cassée',
        up: (db) => {
          db.exec('CREATE TABLE partial (id INTEGER)');
          throw new Error('échec simulé');
        },
      },
    ];
    expect(() => open(broken)).toThrow('échec simulé');
    const db = open();
    expect(db.pragma('user_version', { simple: true })).toBe(migrations.length);
    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE name = 'partial'").get(),
    ).toBeUndefined();
  });

  it('refuse des migrations non contiguës', () => {
    const db = open();
    expect(() => runMigrations(db, [{ version: 2, name: 'trou', up: () => {} }])).toThrow(
      /non contiguës/,
    );
  });

  it('refuse une base plus récente que l’application', () => {
    const db = open();
    db.pragma(`user_version = ${migrations.length + 5}`);
    expect(() => runMigrations(db, migrations)).toThrow(/plus récente/);
  });
});
