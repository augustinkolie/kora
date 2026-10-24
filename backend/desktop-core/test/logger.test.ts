import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '../src/core/logger';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'logger-test-'));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const fixedNow = () => new Date('2026-10-24T10:00:00.000Z');

describe('logger', () => {
  it('écrit une ligne horodatée avec niveau, domaine et données', () => {
    const logger = createLogger({ dir, now: fixedNow });
    logger.child('db').info('ouverte', { version: 1 });
    expect(readFileSync(join(dir, 'main.log'), 'utf8')).toBe(
      '2026-10-24T10:00:00.000Z [INFO] [db] ouverte {"version":1}\n',
    );
  });

  it('sérialise les erreurs avec leur message', () => {
    const logger = createLogger({ dir, now: fixedNow });
    logger.error('échec', new Error('boom'));
    expect(readFileSync(join(dir, 'main.log'), 'utf8')).toContain('"message":"boom"');
  });

  it('effectue la rotation et ne conserve que maxFiles archives', () => {
    const logger = createLogger({ dir, maxBytes: 200, maxFiles: 2, now: fixedNow });
    for (let i = 0; i < 40; i += 1) logger.info(`ligne ${i} ${'x'.repeat(40)}`);
    expect(existsSync(join(dir, 'main.log'))).toBe(true);
    expect(existsSync(join(dir, 'main.log.1'))).toBe(true);
    expect(existsSync(join(dir, 'main.log.2'))).toBe(true);
    expect(existsSync(join(dir, 'main.log.3'))).toBe(false);
    expect(readFileSync(join(dir, 'main.log'), 'utf8')).toContain('ligne 39');
    for (const file of ['main.log', 'main.log.1', 'main.log.2']) {
      expect(readFileSync(join(dir, file)).byteLength).toBeLessThanOrEqual(200);
    }
  });
});
