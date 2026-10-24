import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { windowBackground } from '../src/theme';

const tokensPath = fileURLToPath(
  new URL('../../frontend/design-system/tokens.css', import.meta.url),
);

function bgOf(css: string, selector: RegExp): string | undefined {
  const block = css.match(selector)?.[1];
  return block?.match(/--bg:\s*(#[0-9a-fA-F]{6})/)?.[1];
}

describe('fond de fenêtre', () => {
  const css = readFileSync(tokensPath, 'utf8');

  it('reste identique à --bg de tokens.css (sombre)', () => {
    expect(bgOf(css, /:root,\s*:root\[data-theme='dark'\]\s*\{([^}]*)\}/)?.toUpperCase()).toBe(
      windowBackground.dark,
    );
  });

  it('reste identique à --bg de tokens.css (clair)', () => {
    expect(bgOf(css, /:root\[data-theme='light'\]\s*\{([^}]*)\}/)?.toUpperCase()).toBe(
      windowBackground.light,
    );
  });
});
