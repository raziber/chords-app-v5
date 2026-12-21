import { describe, expect, it } from 'vitest';
import {
  formatSectionHeader,
  isInfoSection,
  parseSectionHeader,
  resolveSongSections,
  songSectionClass,
  songSectionKind,
} from './sectionStyle';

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

  it('recovers leading pre-section info from raw_content for cached catalog and editor songs', () => {
    // Cached catalog UG song whose sections started at [Intro] while raw_content retains leading info.
    const catalogRecovered = resolveSongSections({
      raw_content: [
        'Capo 5th fret',
        '[ch]Cadd9[/ch] = x32033',
        '',
        '[Intro]',
        '[ch]C[/ch] [ch]Am[/ch]',
      ].join('\n'),
      sections: [
        { name: 'Intro', lines: [{ type: 'chords', chords: [{ chord: 'C', position: 0 }, { chord: 'Am', position: 2 }] }] },
      ],
    });
    expect(catalogRecovered).toHaveLength(2);
    expect(catalogRecovered[0]).toEqual({
      name: '',
      kind: 'info',
      lines: [
        { type: 'lyrics', text: 'Capo 5th fret' },
        { type: 'lyrics', text: 'Cadd9 = x32033' },
      ],
    });
    expect(catalogRecovered[1].name).toBe('Intro');

    // Stored editor song whose leading info section was previously coerced to "Verse".
    const coercedEditor = resolveSongSections({
      raw_content: 'Play gently\n\n[Intro]\nAm  G',
      sections: [
        { name: 'Verse', lines: [{ type: 'lyrics', text: 'Play gently' }] },
        { name: 'Intro', lines: [{ type: 'chords', chords: [{ chord: 'Am', position: 0 }, { chord: 'G', position: 4 }] }] },
      ],
    });
    expect(coercedEditor).toHaveLength(2);
    expect(coercedEditor[0]).toEqual({
      name: '',
      kind: 'info',
      lines: [{ type: 'lyrics', text: 'Play gently' }],
    });
    expect(coercedEditor[1].name).toBe('Intro');

    // Empty leading nameless section before a named section is omitted.
    const emptyLeading = resolveSongSections({
      sections: [
        { name: '', lines: [{ type: 'empty' }] },
        { name: 'Verse 1', lines: [{ type: 'lyrics', text: 'Hello' }] },
      ],
    });
    expect(emptyLeading).toHaveLength(1);
    expect(emptyLeading[0].name).toBe('Verse 1');

    // Sectionless songs stay unchanged.
    const sectionless = resolveSongSections({
      raw_content: 'Am  G\nJust lyrics',
      sections: [{ name: 'Verse', lines: [{ type: 'lyrics', text: 'Just lyrics' }] }],
    });
    expect(sectionless).toHaveLength(1);
    expect(sectionless[0].name).toBe('Verse');
    expect(sectionless[0].kind).toBeUndefined();
  });

  it('parses and formats section headers with optional LTR direction markers', () => {
    expect(parseSectionHeader('[Verse 1]')).toEqual({ name: 'Verse 1', ltr: false });
    expect(parseSectionHeader('[Intro >]')).toEqual({ name: 'Intro', ltr: true });
    expect(parseSectionHeader('[פתיחה >]')).toEqual({ name: 'פתיחה', ltr: true });
    expect(parseSectionHeader('[פתיחה →]')).toEqual({ name: 'פתיחה', ltr: true });
    expect(parseSectionHeader('[Am]')).toBeNull();
    expect(parseSectionHeader('[C >]')).toBeNull();
    expect(parseSectionHeader('[>]')).toBeNull();
    expect(parseSectionHeader('[tab]')).toBeNull();

    expect(formatSectionHeader('Intro')).toBe('[Intro]');
    expect(formatSectionHeader('Intro', true)).toBe('[Intro >]');
    expect(formatSectionHeader('[פתיחה >]', false)).toBe('[פתיחה]');
    expect(formatSectionHeader('פתיחה', true)).toBe('[פתיחה >]');
  });
});
