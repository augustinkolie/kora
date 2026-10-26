// Construction du site pour les tests de bout en bout : API de test sur un port fixe
// (`backend/api/scripts/e2e-server.ts`, E2E_API_PORT=34990).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('..', import.meta.url));
const env = { ...process.env, NEXT_PUBLIC_API_URL: 'http://127.0.0.1:34990' };
const next = fileURLToPath(new URL('../../../node_modules/next/dist/bin/next', import.meta.url));
for (const args of [
  ['scripts/build-islands.mjs'],
  [next, 'build'],
  ['scripts/strip-runtime.mjs'],
]) {
  execFileSync(process.execPath, args, { cwd: site, env, stdio: 'inherit' });
}
