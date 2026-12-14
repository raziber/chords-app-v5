import { describe, expect, it } from 'vitest';
import { isTabStaffLine, prepareReaderLines } from './tabParse';
import type { Line } from '../types';

const intro = [
  'eb|---------------15----14------|-----------------15----14-----|',
  'Bb|-----15---------------------|-----15-----------------------|',
  'Gb|---------14-12-----14----14-|---------14-12-----14----14---|',
  'Db|---12-----------------------|---12-------------------------|',
  'Ab|----------------------------|------------------------------|',
  'Eb|----------------------------|------------------------------|',
];

describe('tab parsing', () => {
  it('recognizes alternate tunings and ignores ordinary lyrics', () => {
    expect(isTabStaffLine(intro[0])).toBe(true);
    expect(isTabStaffLine('Play the intro quietly')).toBe(false);
  });

  it('turns stored ASCII tab blocks into structured staves', () => {
    const lines = prepareReaderLines([{ type: 'tab', lines: intro }]);
    expect(lines).toHaveLength(1);
    expect(lines[0].staff?.labels).toEqual(['eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb']);
    expect(lines[0].staff?.strings[0].marks.map(mark => mark.text)).toEqual(['15', '14', '15', '14']);
  });

  it('attaches chords, synced lyrics, and a repeat marker', () => {
    const source: Line[] = [
      { type: 'chords', chords: [{ chord: 'C', position: 4 }, { chord: 'G', position: 16 }] },
      { type: 'lyrics', text: 'e|---0-------3-------|' },
      { type: 'lyrics', text: 'B|---1-------0-------|' },
      { type: 'lyrics', text: 'G|---0-------0-------|' },
      { type: 'lyrics', text: 'D|---2-------0-------|' },
      { type: 'lyrics', text: 'A|---3-------2-------|' },
      { type: 'lyrics', text: 'E|-----------3-------|' },
      { type: 'lyrics', text: 'Hold     on' },
      { type: 'lyrics', text: '(x2)' },
    ];
    const [tab] = prepareReaderLines(source);
    expect(tab.chords?.map(chord => chord.chord)).toEqual(['C', 'G']);
    expect(tab.lyrics).toMatchObject({ text: 'Hold     on', placement: 'below', synced: true });
    expect(tab.repeat).toBe('x2');
  });

  it('keeps unsynced neighboring lyrics as captions', () => {
    const [tab] = prepareReaderLines([
      { type: 'lyrics', text: 'Play the intro quietly' },
      ...intro.map(text => ({ type: 'lyrics' as const, text })),
    ]);
    expect(tab.lyrics).toMatchObject({ text: 'Play the intro quietly', synced: false, placement: 'above' });
  });
});
