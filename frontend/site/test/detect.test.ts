import { describe, expect, it } from 'vitest';
import { detectSystem } from '../lib/detect';

// Agents utilisateurs réels (navigateurs courants, 2026).
const UA = {
  chromeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36',
  firefoxWindows32: 'Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0',
  firefoxWow64: 'Mozilla/5.0 (Windows NT 10.0; WOW64; rv:140.0) Gecko/20100101 Firefox/140.0',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
  chromeLinuxArm:
    'Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15',
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1',
};

describe('detectSystem', () => {
  it('Windows 64 bits, 32 bits et ARM (indications précises de Chromium prioritaires)', () => {
    expect(detectSystem(UA.chromeWindows)).toEqual({
      kind: 'desktop',
      platform: 'win32',
      arch: 'x64',
    });
    expect(detectSystem(UA.firefoxWindows32)).toMatchObject({ arch: 'ia32' });
    expect(detectSystem(UA.firefoxWow64)).toMatchObject({ arch: 'x64' });
    // Chromium annonce toujours « Win64; x64 » : seules ses indications révèlent l'ARM ou le 32 bits.
    expect(
      detectSystem(UA.chromeWindows, { platform: 'Windows', architecture: 'arm', bitness: '64' }),
    ).toMatchObject({ arch: 'arm64' });
    expect(
      detectSystem(UA.chromeWindows, { platform: 'Windows', architecture: 'x86', bitness: '32' }),
    ).toMatchObject({ arch: 'ia32' });
  });

  it('Linux x64 et ARM', () => {
    expect(detectSystem(UA.firefoxLinux)).toEqual({
      kind: 'desktop',
      platform: 'linux',
      arch: 'x64',
    });
    expect(detectSystem(UA.chromeLinuxArm)).toMatchObject({ platform: 'linux', arch: 'arm64' });
  });

  it('macOS, téléphones et inconnus : aucun fichier proposé', () => {
    expect(detectSystem(UA.safariMac).kind).toBe('mac');
    expect(detectSystem(UA.chromeAndroid).kind).toBe('mobile');
    expect(detectSystem(UA.iphone).kind).toBe('mobile');
    expect(detectSystem('curl/8.9.1').kind).toBe('unknown');
  });
});
