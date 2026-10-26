import { brand } from '@app/shared';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Identifiant de la machine fourni par le système (Windows : MachineGuid ; Linux : machine-id). */
async function systemMachineId(): Promise<string | undefined> {
  if (process.platform === 'win32') {
    const output = await new Promise<string>((resolve) => {
      execFile(
        join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe'),
        ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
        { windowsHide: true },
        (error, stdout) => resolve(error ? '' : stdout),
      );
    });
    return /MachineGuid\s+REG_SZ\s+([0-9a-f-]+)/i.exec(output)?.[1];
  }
  for (const file of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
    try {
      const id = (await readFile(file, 'utf8')).trim();
      if (id) return id;
    } catch {
      // Fichier suivant.
    }
  }
  return undefined;
}

/**
 * Empreinte de l'appareil (§10.2) : identifiant de la machine haché avec un sel propre à
 * l'application (jamais l'identifiant brut). Sans identifiant système : identifiant aléatoire
 * conservé dans le dossier de l'application.
 */
export async function deviceFingerprint(userData: string): Promise<string> {
  let id = await systemMachineId();
  if (!id) {
    const file = join(userData, 'device-id');
    if (existsSync(file)) id = (await readFile(file, 'utf8')).trim();
    if (!id) {
      id = randomUUID();
      await writeFile(file, id);
    }
  }
  return createHash('sha256').update(`${id}:${brand.appId}`).digest('hex');
}
