// Outils externes pour les tests (yt-dlp, FFmpeg), installés une fois dans `.cache/tools/`
// au format du BinaryManager (`<nom>/<version>/…` + `installed.json`), depuis le manifeste et avec
// vérification SHA-256. Téléchargement par l'aria2 embarqué (reprise après coupure).
//
//   node scripts/fetch-test-tools.mjs            yt-dlp et FFmpeg
//   node scripts/fetch-test-tools.mjs yt-dlp     un seul outil
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  copyFileSync,
  chmodSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const target = `${process.platform}-${process.arch}`;
const manifest = JSON.parse(
  readFileSync(
    join(root, 'backend', 'desktop-core', 'resources', 'binaries', 'manifest.json'),
    'utf8',
  ),
);
const cache = join(root, '.cache', 'tools');
const downloads = join(root, '.cache', 'downloads');
const exe = (name) => (process.platform === 'win32' ? `${name}.exe` : name);
const aria2 = join(root, 'backend', 'desktop-core', 'resources', 'bin', target, exe('aria2c'));

function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });
}

function findFile(dir, name) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === name.toLowerCase()) return full;
    if (entry.isDirectory()) {
      const found = findFile(full, name);
      if (found) return found;
    }
  }
  return undefined;
}

async function install(name) {
  const entry = manifest.binaries[name];
  const artifact = entry?.platforms[target];
  if (!artifact) throw new Error(`${name} : aucun build pour ${target}`);
  const record = join(cache, name, 'installed.json');
  if (existsSync(record) && JSON.parse(readFileSync(record, 'utf8')).version === entry.version) {
    console.log(`✓ ${name} ${entry.version} déjà présent`);
    return;
  }
  if (!existsSync(aria2)) throw new Error('aria2c absent : lancez « pnpm fetch:binaries ».');
  mkdirSync(downloads, { recursive: true });
  const fileName = `${name}-${entry.version}-${target}.${artifact.archive === 'none' ? 'bin' : artifact.archive}`;
  const archive = join(downloads, fileName);
  if (!existsSync(archive) || existsSync(`${archive}.aria2`)) {
    console.log(`↓ ${name} ${entry.version}, ${(artifact.size / 1024 ** 2).toFixed(0)} Mo`);
    const result = spawnSync(
      aria2,
      [
        `--dir=${downloads}`,
        `--out=${fileName}`,
        '--continue=true',
        '--auto-save-interval=1',
        '--max-connection-per-server=8',
        '--split=8',
        '--min-split-size=1M',
        '--file-allocation=none',
        '--console-log-level=warn',
        '--summary-interval=10',
        ...artifact.urls,
      ],
      { stdio: 'inherit' },
    );
    if (result.status !== 0)
      throw new Error(`téléchargement de ${name} impossible (aria2 ${result.status})`);
  }
  const actual = await sha256(archive);
  if (actual !== artifact.sha256) {
    rmSync(archive, { force: true });
    throw new Error(`${name} : SHA-256 invalide`);
  }

  const versionDir = join(cache, name, entry.version);
  const staging = `${versionDir}.staging`;
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  if (artifact.archive === 'none') {
    copyFileSync(archive, join(staging, exe(entry.executables[0])));
  } else {
    const tar =
      process.platform === 'win32'
        ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
        : 'tar';
    const result = spawnSync(tar, ['-x', '-f', archive, '-C', staging], { stdio: 'inherit' });
    if (result.status !== 0) throw new Error(`extraction de ${name} impossible`);
  }
  const files = {};
  for (const executable of entry.executables) {
    const found = findFile(staging, exe(executable));
    if (!found) throw new Error(`${exe(executable)} introuvable`);
    if (process.platform !== 'win32') chmodSync(found, 0o755);
    files[executable] = relative(staging, found);
  }
  rmSync(versionDir, { recursive: true, force: true });
  renameSync(staging, versionDir);
  writeFileSync(
    record,
    JSON.stringify(
      { version: entry.version, sha256: actual, files, installedAt: Date.now() },
      null,
      2,
    ),
  );
  console.log(`✓ ${name} ${entry.version} installé dans .cache/tools/${name}`);
}

const wanted = process.argv.slice(2);
for (const name of wanted.length > 0 ? wanted : ['yt-dlp', 'ffmpeg']) await install(name);
