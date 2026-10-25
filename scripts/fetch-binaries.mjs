// Télécharge les binaires embarqués dans l'installateur (aria2, §5.1) pour une ou plusieurs
// cibles, vérifie leur SHA-256 et les place dans backend/desktop-core/resources/bin/<cible>/.
//
//   node scripts/fetch-binaries.mjs                 cible courante
//   node scripts/fetch-binaries.mjs --target linux-x64
//   node scripts/fetch-binaries.mjs --all           toutes les cibles du manifeste
//
// Déjà présent et conforme : rien n'est retéléchargé (fonctionne hors ligne).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const resources = join(root, 'backend', 'desktop-core', 'resources');
const manifest = JSON.parse(readFileSync(join(resources, 'binaries', 'manifest.json'), 'utf8'));
const cacheDir = join(resources, 'bin', '.cache');

function parseTargets(argv) {
  const all = Object.values(manifest.binaries)
    .filter((entry) => entry.bundled)
    .flatMap((entry) => Object.keys(entry.platforms));
  if (argv.includes('--all')) return [...new Set(all)];
  const index = argv.indexOf('--target');
  if (index !== -1) return [argv[index + 1]];
  return [`${process.platform}-${process.arch}`];
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function systemTar() {
  return process.platform === 'win32'
    ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar';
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

async function download(urls, destination) {
  let lastError;
  for (const url of urls) {
    try {
      const response = await fetch(url, { redirect: 'follow' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
      return;
    } catch (error) {
      lastError = error;
      console.warn(`  échec sur ${url} : ${error.message}`);
    }
  }
  throw lastError ?? new Error('aucune URL');
}

async function fetchBundled(name, entry, target) {
  const artifact = entry.platforms[target];
  if (!artifact) {
    console.log(`- ${name} : aucun build pour ${target}`);
    return;
  }
  const outDir = join(resources, 'bin', target);
  const marker = join(outDir, `${name}.sha256`);
  if (existsSync(marker) && readFileSync(marker, 'utf8').trim() === artifact.sha256) {
    console.log(`✓ ${name} ${entry.version} (${target}) déjà présent`);
    return;
  }

  mkdirSync(cacheDir, { recursive: true });
  const archive = join(cacheDir, `${name}-${entry.version}-${target}.${artifact.archive}`);
  if (!existsSync(archive) || sha256(archive) !== artifact.sha256) {
    console.log(
      `↓ ${name} ${entry.version} (${target}), ${(artifact.size / 1024 ** 2).toFixed(1)} Mo`,
    );
    await download(artifact.urls, archive);
  }
  const actual = sha256(archive);
  if (actual !== artifact.sha256) {
    rmSync(archive, { force: true });
    throw new Error(
      `SHA-256 invalide pour ${name} (${target}) : attendu ${artifact.sha256}, obtenu ${actual}`,
    );
  }

  const staging = mkdtempSync(join(tmpdir(), 'fetch-binaries-'));
  try {
    const result = spawnSync(systemTar(), ['-x', '-f', archive, '-C', staging], {
      stdio: 'inherit',
    });
    if (result.status !== 0) throw new Error(`extraction impossible (tar, code ${result.status})`);
    mkdirSync(outDir, { recursive: true });
    for (const executable of entry.executables) {
      const fileName = target.startsWith('win32') ? `${executable}.exe` : executable;
      const found = findFile(staging, fileName);
      if (!found) throw new Error(`${fileName} introuvable dans l'archive`);
      copyFileSync(found, join(outDir, fileName));
      if (!target.startsWith('win32')) chmodSync(join(outDir, fileName), 0o755);
    }
    writeFileSync(marker, artifact.sha256);
    console.log(
      `✓ ${name} ${entry.version} (${target}) vérifié et installé dans resources/bin/${target}`,
    );
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

for (const target of parseTargets(process.argv.slice(2))) {
  for (const [name, entry] of Object.entries(manifest.binaries)) {
    if (entry.bundled) await fetchBundled(name, entry, target);
  }
}
