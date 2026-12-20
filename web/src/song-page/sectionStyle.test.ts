import { describe, expect, it } from 'vitest';
import { songSectionClass, songSectionKind } from './sectionStyle';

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
  });

  it('keeps the shared rail class and only changes the kind modifier', () => {
    expect(songSectionClass('Chorus')).toBe('song-section song-section--chorus');
    expect(songSectionClass('Verse')).toBe('song-section song-section--verse');
  });
});
