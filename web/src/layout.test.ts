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

  it('keeps the full desktop sidebar and content offset on the song page without altering mobile rules', () => {
    const desktopBlock = /@media\s*\(min-width:\s*768px\)\s*\{(?:[^{}]+|\{[^{}]*\})*\}/gs;
    const mobileBlock = /@media\s*\(max-width:\s*767px\)\s*\{(?:[^{}]+|\{[^{}]*\})*\}/gs;
    const desktopEmber = (ember.match(desktopBlock) ?? []).join('\n');
    const mobileEmber = (ember.match(mobileBlock) ?? []).join('\n');
    const nonMobileEmber = ember.replace(mobileBlock, '');

    expect(desktopEmber).toMatch(/main\s*\{[^}]*padding:\s*0\s+24px\s+32px\s+calc\(var\(--sidebar-width\)\s*\+\s*24px\)/s);
    expect(desktopEmber).toMatch(/\.nav\s*\{[^}]*width:\s*var\(--sidebar-width\)[^}]*display:\s*flex/s);
    expect(desktopEmber).toMatch(/main:has\(\.song-page-layout\)\s+\.nav[^{]*\{[^}]*width:\s*var\(--sidebar-width\)/s);
    expect(desktopEmber).toMatch(/main\s+\.content:has\(\.song-page-layout\)[^{]*\{[^}]*margin-left:\s*0/s);
    expect(desktopEmber).toMatch(/main\s+\.content:has\(\.song-page-layout\)\s*\{[^}]*padding-top:\s*0/s);

    expect(nonMobileEmber).not.toMatch(/main:has\(\.song-page-layout\)\s*\{[^}]*padding\s*:/s);
    expect(nonMobileEmber).not.toMatch(/main:has\(\.song-page-layout\)\s+\.nav[^{]*\{[^}]*display:\s*none/s);
    expect(nonMobileEmber).toMatch(/main:has\(\.song-page-layout\)\s+\.app-header\s*\{[^}]*display:\s*none/s);

    expect(reader).not.toMatch(/main:has\(\.song-page-layout\)\s+\.nav/);
    expect(reader).not.toMatch(/\.content:has\(\.song-page-layout\)\s*\{[^}]*margin-left:/s);
    expect(reader).toMatch(/\.song-page-layout\{[^}]*width:100%/);

    expect(mobileEmber).toMatch(/main:has\(\.song-page-layout\)\s+\.nav[^{]*\{[^}]*display:\s*none/s);
    expect(mobileEmber).toMatch(/main:has\(\.song-page-layout\)\s*\{[^}]*padding:\s*0/s);
    expect(mobileEmber).toMatch(/main:has\(\.song-page-layout\)\s+\.content[^{]*\{[^}]*width:\s*100%/s);
    expect(mobileEmber).toMatch(/main\s+\.nav\s+\.nav-brand[^{]*\{[^}]*display:\s*none/s);
  });

  it('docks the desktop metronome panel on the right, integrates it into the rail at >=1024px, and keeps the mobile bottom sheet', () => {
    const mediaBlock = (query: string) =>
      (ember.match(new RegExp(`@media\\s*\\(${query}\\)\\s*\\{(?:[^{}]+|\\{[^{}]*\\})*\\}`, 'gs')) ?? []).join('\n');
    const desktopEmber = mediaBlock('min-width:\\s*768px');
    const dockedEmber = mediaBlock('min-width:\\s*1024px');
    const wideEmber = mediaBlock('min-width:\\s*1280px');
    const mobileEmber = mediaBlock('max-width:\\s*767px');

    expect(ember).toMatch(/--metronome-panel-width:\s*300px/);
    expect(wideEmber).toMatch(/--metronome-panel-width:\s*320px/);

    expect(desktopEmber).toMatch(/\.metronome-panel\s*\{[^}]*position:\s*fixed[^}]*top:\s*var\(--song-header-height\)[^}]*right:\s*0[^}]*bottom:\s*0[^}]*width:\s*var\(--metronome-panel-width\)/s);
    expect(desktopEmber).not.toMatch(/\.song-page-layout\.has-metronome-panel\s+\.song-page-body/);

    expect(dockedEmber).not.toMatch(/\.song-page-layout\.has-metronome-panel\s+\.song-page-body/);
    expect(dockedEmber).toMatch(/\.song-page-layout\.stage-shell\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*var\(--song-rail-width\)/s);

    expect(mobileEmber).toMatch(/\.chord-sheet\.metronome-modal\s*\{[^}]*width:\s*100%/s);
    expect(mobileEmber).not.toMatch(/\.metronome-panel/);
  });
});
