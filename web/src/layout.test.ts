import { describe, expect, it } from 'vitest';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';

const containment = readFileSync(new URL('./containment.css', import.meta.url), 'utf8');
const styles = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
const reader = readFileSync(new URL('./reader.css', import.meta.url), 'utf8');
const platform = readFileSync(new URL('./platform.css', import.meta.url), 'utf8');

describe('page layout', () => {
  it('contains wide content without disabling the reader content scroller', () => {
    expect(containment).toMatch(/html,\s*body,\s*#root\s*\{[^}]*overflow-x:\s*clip/s);
    expect(containment).toMatch(/main,\s*\.content\s*\{[^}]*min-width:\s*0/s);
    expect(containment).not.toMatch(/main,\s*\.content\s*\{[^}]*width:\s*100%/s);
    expect(styles).toMatch(/\.sheet\{[^}]*overflow:auto/);
  });

  it('keeps the adjustable lyrics size more specific than the base font shorthand', () => {
    expect(styles).toMatch(/\.sheet pre\{[^}]*font:15px\/1\.5/);
    expect(reader).toMatch(/\.sheet\.sheet pre,\.sheet\.sheet \.tab\{font-size:var\(--lyrics-font-size,15px\)\}/);
  });

  it('uses the compact reader shell without reserving bottom-navigation space', () => {
    expect(platform).toMatch(/\.reader-view>header\{height:48px\}/);
    expect(platform).toMatch(/\.reader-view\{padding-bottom:calc\(24px \+ env\(safe-area-inset-bottom\)\)\}/);
    expect(reader).toMatch(/\.reader-tools\{[^}]*display:flex[^}]*flex-wrap:wrap/);
  });
});
