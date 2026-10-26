// Services des tests : PostgreSQL et Mailpit (Docker), base migrée puis vidée.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');

export const TEST_DATABASE_URL = 'postgresql://licenses:licenses@127.0.0.1:55432/licenses';

export default function setup(): void {
  try {
    execFileSync('docker', ['compose', 'up', '-d', '--wait'], { cwd: root, stdio: 'pipe' });
  } catch (error) {
    throw new Error(
      `Docker est nécessaire aux tests du serveur de licences (PostgreSQL, Mailpit) : ${String(error)}`,
    );
  }
  execFileSync(
    process.execPath,
    [join(root, '..', '..', 'node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'deploy'],
    {
      cwd: root,
      stdio: 'pipe',
      env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    },
  );
}
