import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { extractArchive, findFile, sha256File } from '../src/core/binaries/archive';
import { runProcess } from '../src/core/process';
import { systemTar } from '../src/core/binaries/archive';
import { createZip } from './helpers/zip';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'archive-test-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('sha256File', () => {
  it('calcule l’empreinte en flux', async () => {
    const file = join(dir, 'a.txt');
    writeFileSync(file, 'abc');
    expect(await sha256File(file)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('extractArchive', () => {
  it('zip : extrait l’arborescence et retrouve l’exécutable', async () => {
    const archive = join(dir, 'tool.zip');
    writeFileSync(
      archive,
      createZip({ 'tool-1.0/bin/Tool.EXE': 'binaire', 'tool-1.0/LICENSE': 'licence' }),
    );
    const dest = join(dir, 'out');
    await extractArchive(archive, 'zip', dest, 'tool.exe');
    const found = await findFile(dest, process.platform === 'win32' ? 'tool.exe' : 'Tool.EXE');
    expect(found).toBeDefined();
    expect(readFileSync(found!, 'utf8')).toBe('binaire');
  });

  it('tar.gz : extrait avec le tar du système', async () => {
    const source = join(dir, 'src');
    const archive = join(dir, 'tool.tar.gz');
    const nested = join(source, 'pkg', 'bin');
    await import('node:fs/promises').then((fs) => fs.mkdir(nested, { recursive: true }));
    writeFileSync(join(nested, 'whisper-cli'), 'elf');
    const created = await runProcess(systemTar(), ['-c', '-z', '-f', archive, '-C', source, 'pkg']);
    expect(created.code).toBe(0);
    const dest = join(dir, 'out');
    await extractArchive(archive, 'tar.gz', dest, 'whisper-cli');
    expect(await findFile(dest, 'whisper-cli')).toBe(join(dest, 'pkg', 'bin', 'whisper-cli'));
  });

  it('tar.xz (FFmpeg Linux) : extrait avec le tar du système', async () => {
    const source = join(dir, 'src');
    await import('node:fs/promises').then((fs) =>
      fs.mkdir(join(source, 'ffmpeg', 'bin'), { recursive: true }),
    );
    writeFileSync(join(source, 'ffmpeg', 'bin', 'ffmpeg'), 'elf');
    const archive = join(dir, 'ffmpeg.tar.xz');
    expect(
      (await runProcess(systemTar(), ['-c', '-J', '-f', archive, '-C', source, 'ffmpeg'])).code,
    ).toBe(0);
    const dest = join(dir, 'out');
    await extractArchive(archive, 'tar.xz', dest, 'ffmpeg');
    expect(readFileSync((await findFile(dest, 'ffmpeg'))!, 'utf8')).toBe('elf');
  });

  it('none : le fichier téléchargé devient l’exécutable', async () => {
    const download = join(dir, 'yt-dlp.bin');
    writeFileSync(download, 'script');
    const dest = join(dir, 'out');
    await extractArchive(download, 'none', dest, 'yt-dlp.exe');
    expect(readFileSync(join(dest, 'yt-dlp.exe'), 'utf8')).toBe('script');
  });

  it('archive hostile : aucun fichier n’est écrit hors du dossier d’extraction', async () => {
    const archive = join(dir, 'evil.zip');
    writeFileSync(archive, createZip({ '../evil.txt': 'x', 'ok.txt': 'y' }));
    const dest = join(dir, 'nested', 'out');
    // tar refuse l'entrée (erreur) ou la neutralise : dans les deux cas, rien ne sort de `dest`.
    await extractArchive(archive, 'zip', dest, 'ok.txt').catch(() => undefined);
    expect(existsSync(join(dir, 'nested', 'evil.txt'))).toBe(false);
    expect(existsSync(join(dir, 'evil.txt'))).toBe(false);
  });

  it('archive corrompue : erreur d’extraction', async () => {
    const archive = join(dir, 'broken.zip');
    writeFileSync(archive, Buffer.from('ceci n’est pas une archive'));
    await expect(extractArchive(archive, 'zip', join(dir, 'out'), 'x')).rejects.toThrow(
      /Extraction impossible/,
    );
  });
});
