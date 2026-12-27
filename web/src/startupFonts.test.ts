import { describe, expect, it, vi } from 'vitest';
import { prepareStartupFonts } from './startupFonts';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';

describe('startup typography', () => {
  it('settles instantly when all five critical font faces are available', async () => {
    const load = vi.fn().mockResolvedValue([{}]);
    expect(await prepareStartupFonts({load})).toBe(true);
    expect(load).toHaveBeenCalledTimes(5);
    expect(load).toHaveBeenCalledWith('400 16px Assistant', 'שיר');
  });
  it('chooses stable fallback when any font is unavailable or too slow', async () => {
    expect(await prepareStartupFonts(undefined)).toBe(false);
    expect(await prepareStartupFonts({load:vi.fn().mockResolvedValue([])})).toBe(false);
    expect(await prepareStartupFonts({load:vi.fn().mockRejectedValue(new Error('network'))})).toBe(false);
    vi.useFakeTimers();
    try {
      const slow = prepareStartupFonts({load:vi.fn().mockReturnValue(new Promise(()=>{}))},180);
      await vi.advanceTimersByTimeAsync(180);
      expect(await slow).toBe(false);
    } finally { vi.useRealTimers(); }
  });
  it('uses preloaded first-party UI faces and no remote duplicate CSS', () => {
    const html = readFileSync(new URL('../index.html',import.meta.url),'utf8');
    const css = readFileSync(new URL('../public/ui-fonts-v1/ui-fonts.css',import.meta.url),'utf8');
    const reader = readFileSync(new URL('./song-page/hebrew-font.css',import.meta.url),'utf8');
    expect(html).not.toContain('fonts.googleapis.com');
    expect(html).toContain('inter-latin-wght-normal.woff2');
    expect(html).toContain('assistant-hebrew-wght-normal.woff2');
    expect(css).not.toContain('font-display: swap');
    expect(reader).not.toContain('family=Inter');
    expect(reader).not.toContain('family=Assistant');
  });
});
