import { describe, expect, it } from 'vitest';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';

const containment = readFileSync(new URL('./containment.css', import.meta.url), 'utf8');
const styles = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
const reader = readFileSync(new URL('./song-page/song-page.css', import.meta.url), 'utf8');
const songCard = readFileSync(new URL('./song-card.css', import.meta.url), 'utf8');
const ember = readFileSync(new URL('./ember.css', import.meta.url), 'utf8');
const searchLibrary = readFileSync(new URL('./search-library.css', import.meta.url), 'utf8');

describe('page layout', () => {
  it('allows song list columns and cards to shrink around long titles', () => {
    expect(songCard).toMatch(/\.song-list\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s);
    expect(songCard).toMatch(/\.song-list\s*>\s*\*\s*\{[^}]*min-width:\s*0/s);
    expect(songCard).toMatch(/\.song-card\.interactive-song-card\s*\{[^}]*max-width:\s*100%/s);
  });

  it('prevents touch tap highlights and sticky hover states on interactive song cards', () => {
    expect(songCard).toMatch(/\.song-card\.interactive-song-card\s*\{[^}]*-webkit-tap-highlight-color:\s*transparent/s);
    expect(songCard).toMatch(/\.song-card\.interactive-song-card\s*\{[^}]*user-select:\s*none/s);
    expect(songCard).toMatch(/\.song-card\.interactive-song-card\s*\{[^}]*-webkit-touch-callout:\s*none/s);

    const hoverFineBlock = /@media\s*\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)\s*\{(?:[^{}]+|\{[^{}]*\})*\}/gs;
    const hoverFineBlocks = (css: string) => (css.match(hoverFineBlock) ?? []).join('\n');
    const withoutHoverFine = (css: string) => css.replace(hoverFineBlock, '');

    expect(hoverFineBlocks(songCard)).toMatch(/\.song-card\.interactive-song-card:hover/);
    expect(hoverFineBlocks(songCard)).toMatch(/\.song-card\.interactive-song-card:hover\s+\.song-card-artist/);
    expect(hoverFineBlocks(ember)).toMatch(/\.song-card\.interactive-song-card:hover/);
    expect(hoverFineBlocks(ember)).toMatch(/\.song-card\.interactive-song-card:hover\s+\.song-card-artist/);
    expect(hoverFineBlocks(searchLibrary)).toMatch(/\.song-result\s+\.song-card:hover/);
    expect(hoverFineBlocks(styles)).toMatch(/\.song-card:hover/);

    expect(withoutHoverFine(songCard)).not.toMatch(/\.song-card[^{}]*:hover/);
    expect(withoutHoverFine(ember)).not.toMatch(/\.song-card[^{}]*:hover/);
    expect(withoutHoverFine(styles)).not.toMatch(/\.song-card[^{}]*:hover/);
    expect(withoutHoverFine(searchLibrary)).not.toMatch(/(?<!\.reordering\s)\.song-card[^{}]*:hover/);
  });
  it('contains wide content without disabling the reader content scroller', () => {
    expect(containment).toMatch(/html,\s*body,\s*#root\s*\{[^}]*overflow-x:\s*clip/s);
    expect(containment).toMatch(/main,\s*\.content\s*\{[^}]*min-width:\s*0/s);
    expect(containment).not.toMatch(/main,\s*\.content\s*\{[^}]*width:\s*100%/s);
    expect(styles).toMatch(/\.sheet\{[^}]*overflow:auto/);
  });

  it('keeps the adjustable lyrics size more specific than the base font shorthand', () => {
    expect(styles).toMatch(/\.sheet pre\{[^}]*font:15px\/1\.5/);
    expect(reader).toMatch(/\.sheet\.sheet pre,\.sheet\.sheet \.tab\{font-size:var\(--lyrics-font-size,15px\);line-height:1;padding-bottom:\.15em\}/);
    expect(reader).toMatch(/--chord-lyric-gap/);
    expect(reader).toMatch(/--line-gap/);
    expect(reader).toMatch(/--heading-gap/);
    expect(reader).toMatch(/\.sheet\.sheet \.song-lines>:last-child:not\(:has\(\.measured-row\)\),\.sheet\.sheet \.song-lines>:last-child \.measured-row:last-child\{margin-bottom:var\(--section-end-gap/);
    expect(reader).toMatch(/\.sheet\.sheet section\{margin:0\}/);
  });
});
