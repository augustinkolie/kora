import { describe, expect, it } from 'vitest';
import { brand } from '../src/brand';
import { buildCsp } from '../src/security/csp';

function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp.split(';').map((part) => {
      const [name = '', ...values] = part.trim().split(/\s+/);
      return [name, values];
    }),
  );
}

describe('buildCsp', () => {
  it('production : aucune source inline ni distante', () => {
    const csp = buildCsp('production');
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toMatch(/https?:/);
    expect(csp).not.toMatch(/\bfile:/);
    const d = directives(csp);
    expect(d.get('script-src')).toEqual(["'self'"]);
    expect(d.get('style-src')).toEqual(["'self'"]);
    expect(d.get('connect-src')).toEqual(["'self'"]);
    expect(d.get('object-src')).toEqual(["'none'"]);
  });

  it('autorise le protocole média calculé depuis brand.ts', () => {
    const d = directives(buildCsp('production'));
    expect(d.get('media-src')).toContain(`${brand.mediaScheme}:`);
    expect(d.get('img-src')).toContain(`${brand.mediaScheme}:`);
  });

  it('développement : ouvre uniquement le serveur Vite local', () => {
    const d = directives(buildCsp('development'));
    expect(d.get('connect-src')).toEqual(["'self'", 'ws://localhost:5173']);
    expect(d.get('script-src')).toContain("'unsafe-inline'");
    expect(d.get('default-src')).toEqual(["'self'"]);
  });
});
