import { expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Aucune erreur dans le journal de l'application : un événement jeté (contrat non respecté)
 * ou une exception inattendue, invisibles dans l'interface, font échouer le test.
 */
export function expectNoLoggedErrors(userData: string): void {
  const file = join(userData, 'logs', 'main.log');
  if (!existsSync(file)) return;
  const errors = readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.includes('[ERROR]'));
  expect(errors).toEqual([]);
}
