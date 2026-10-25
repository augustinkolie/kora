import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildAria2Args,
  DownloadError,
  errorForExitCode,
  parseAria2Progress,
  type Aria2Progress,
} from '../src/core/binaries/aria2-cli';
import { createLineSplitter } from '../src/core/process';

/** Sorties réelles d'aria2 1.37.0 (Windows x64) capturées à travers un pipe. */
function fixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', name), 'utf8');
}

function progressOf(output: string): Aria2Progress[] {
  const results: Aria2Progress[] = [];
  const splitter = createLineSplitter((line) => {
    const progress = parseAria2Progress(line);
    if (progress) results.push(progress);
  });
  splitter.push(output);
  splitter.flush();
  return results;
}

const MiB = 1024 ** 2;
const KiB = 1024;

describe('parseAria2Progress', () => {
  it('lit une ligne de résumé complète', () => {
    expect(parseAria2Progress('[#367cc3 4.2MiB/12MiB(33%) CN:4 DL:466KiB ETA:18s]')).toEqual({
      bytesDone: Math.round(4.2 * MiB),
      bytesTotal: 12 * MiB,
      speed: 466 * KiB,
      eta: 18,
    });
  });

  it('convertit les durées avec heures et minutes', () => {
    expect(parseAria2Progress('[#a 1MiB/2GiB(0%) CN:1 DL:10KiB ETA:1h2m3s]')?.eta).toBe(3723);
    expect(parseAria2Progress('[#a 1MiB/2MiB(50%) CN:1 DL:10KiB ETA:6m16s]')?.eta).toBe(376);
  });

  it('ignore la taille inconnue (0B/0B) et les autres lignes', () => {
    expect(parseAria2Progress('[#a33ae5 0B/0B CN:1 DL:0B]')).toBeUndefined();
    expect(parseAria2Progress('FILE: out/yt.exe')).toBeUndefined();
    expect(
      parseAria2Progress(' *** Download Progress Summary as of Sat Oct 24 *** '),
    ).toBeUndefined();
  });

  it('ligne sans ETA (fin de téléchargement)', () => {
    expect(parseAria2Progress('[#7c73aa 12MiB/12MiB(99%) CN:1 DL:191KiB]')).toEqual({
      bytesDone: 12 * MiB,
      bytesTotal: 12 * MiB,
      speed: 191 * KiB,
    });
  });

  it('sortie réelle : démarrage puis progression croissante', () => {
    const progress = progressOf(fixture('aria2-start.win64.txt'));
    expect(progress.length).toBeGreaterThan(5);
    expect(progress.every((p) => p.bytesTotal === 12 * MiB)).toBe(true);
    expect(progress.at(-1)!.bytesDone).toBeGreaterThan(progress[0]!.bytesDone);
  });

  it('sortie réelle : reprise après interruption puis fin', () => {
    const progress = progressOf(fixture('aria2-resume-complete.win64.txt'));
    // La reprise repart des 352 Kio déjà téléchargés, pas de zéro.
    expect(progress[0]!.bytesDone).toBe(352 * KiB);
    expect(progress.at(-1)!.bytesDone).toBe(12 * MiB);
  });

  it('sortie réelle : fichier introuvable, aucune progression', () => {
    expect(progressOf(fixture('aria2-not-found.win64.txt'))).toEqual([]);
  });
});

describe('arguments et erreurs', () => {
  const args = buildAria2Args({
    aria2Path: 'aria2c',
    urls: ['https://a.invalid/f.zip', 'https://b.invalid/f.zip'],
    dir: '/tmp/d',
    fileName: 'f.zip',
  });

  it('reprise, état enregistré chaque seconde, arrêt avec l’application', () => {
    expect(args).toContain('--continue=true');
    expect(args).toContain('--auto-save-interval=1');
    expect(args).toContain(`--stop-with-process=${process.pid}`);
    expect(args).toContain('--max-tries=0');
    expect(args).toContain('--check-certificate=true');
  });

  it('les miroirs sont passés en fin de commande, sans shell ni concaténation', () => {
    expect(args.slice(-2)).toEqual(['https://a.invalid/f.zip', 'https://b.invalid/f.zip']);
  });

  it('codes de sortie aria2 → erreurs affichables', () => {
    expect(errorForExitCode(9).code).toBe('disk-full');
    expect(errorForExitCode(3).code).toBe('network');
    expect(errorForExitCode(19).code).toBe('network');
    expect(errorForExitCode(1)).toBeInstanceOf(DownloadError);
    expect(errorForExitCode(1).code).toBe('unknown');
  });
});
