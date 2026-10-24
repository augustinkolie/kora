import { describe, expect, it } from 'vitest';
import { isModestHardware, resolveModestMode } from '../src/core/system';

const GIB = 1024 ** 3;

describe('détection PC modeste', () => {
  it('RAM ≤ 4 Go ou ≤ 2 cœurs', () => {
    expect(isModestHardware({ totalMemoryBytes: 3.8 * GIB, logicalCores: 4 })).toBe(true);
    expect(isModestHardware({ totalMemoryBytes: 4 * GIB, logicalCores: 8 })).toBe(true);
    expect(isModestHardware({ totalMemoryBytes: 16 * GIB, logicalCores: 2 })).toBe(true);
    expect(isModestHardware({ totalMemoryBytes: 7.8 * GIB, logicalCores: 4 })).toBe(false);
  });

  it('le choix de l’utilisateur l’emporte sur la détection', () => {
    expect(resolveModestMode('auto', true)).toBe(true);
    expect(resolveModestMode('auto', false)).toBe(false);
    expect(resolveModestMode('on', false)).toBe(true);
    expect(resolveModestMode('off', true)).toBe(false);
  });
});
