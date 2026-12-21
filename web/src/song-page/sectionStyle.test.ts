import { describe, expect, it } from 'vitest';
import { isInfoSection, songSectionClass, songSectionKind } from './sectionStyle';

describe('song section rails', () => {
  it('classifies English and Hebrew section titles onto the shared rail kinds', () => {
    expect(songSectionKind('Intro')).toBe('measure');
    expect(songSectionKind('Outro')).toBe('measure');
    expect(songSectionKind('Verse 1')).toBe('verse');
    expect(songSectionKind('בית')).toBe('verse');
    expect(songSectionKind('Pre-Chorus')).toBe('prechorus');
    expect(songSectionKind('Chorus')).toBe('chorus');
    expect(songSectionKind('פזמון')).toBe('chorus');
    expect(songSectionKind('Bridge')).toBe('bridge');
    expect(songSectionKind('גשר')).toBe('bridge');
    expect(songSectionKind('', 'info')).toBe('info');
  });

  it('keeps the shared rail class and only changes the kind modifier', () => {
    expect(songSectionClass('Chorus')).toBe('song-section song-section--chorus');
    expect(songSectionClass('Verse')).toBe('song-section song-section--verse');
    expect(songSectionClass('', 'info')).toBe('song-section song-section--info');
  });

  it('identifies explicit info sections and nameless catalog pre-section blocks without affecting sectionless songs', () => {
    const explicitInfo = [{ name: '', kind: 'info' as const }, { name: 'Intro' }];
    expect(isInfoSection(explicitInfo[0], 0, explicitInfo)).toBe(true);
    expect(isInfoSection(explicitInfo[1], 1, explicitInfo)).toBe(false);

    // Explicit info stays info even when a following section header has no lines yet.
    const infoOnly = [{ name: '', kind: 'info' as const }];
    expect(isInfoSection(infoOnly[0], 0, infoOnly)).toBe(true);

    // Catalog song with unlabeled text before [Verse 1] renders as info.
    const catalogPreSection = [{ name: '' }, { name: 'Verse 1' }];
    expect(isInfoSection(catalogPreSection[0], 0, catalogPreSection)).toBe(true);
    expect(isInfoSection(catalogPreSection[1], 1, catalogPreSection)).toBe(false);

    // A song with no named sections at all is not misclassified as an info block.
    const sectionlessNameless = [{ name: '' }];
    expect(isInfoSection(sectionlessNameless[0], 0, sectionlessNameless)).toBe(false);

    const sectionlessVerse = [{ name: 'Verse' }];
    expect(isInfoSection(sectionlessVerse[0], 0, sectionlessVerse)).toBe(false);
  });
});
