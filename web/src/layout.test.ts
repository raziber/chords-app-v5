import { describe, expect, it } from 'vitest';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';

const containment = readFileSync(new URL('./containment.css', import.meta.url), 'utf8');
const styles = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

describe('page layout', () => {
  it('contains wide content without disabling the reader content scroller', () => {
    expect(containment).toMatch(/html,\s*body,\s*#root\s*\{[^}]*overflow-x:\s*clip/s);
    expect(containment).toMatch(/main,\s*\.content\s*\{[^}]*min-width:\s*0/s);
    expect(containment).not.toMatch(/main,\s*\.content\s*\{[^}]*width:\s*100%/s);
    expect(styles).toMatch(/\.sheet\{[^}]*overflow:auto/);
  });
});
