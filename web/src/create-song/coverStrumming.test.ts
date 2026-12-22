import { describe, expect, it } from 'vitest';
import { coverCropRect, isCoverDataUrl } from './coverImage';
import { nextStrumCode, resizeMeasures, slotsPerBar } from './StrummingEditor';
import { buildCreateSongInput, draftFromSong, EMPTY_SONG_DRAFT } from './songEditorModel';
import { validAlbumCoverUrl } from '../SongCover';

const cover = `data:image/jpeg;base64,${'A'.repeat(400)}`;
const pattern = { part: 'Chorus', denominator: 8, bpm: 96, is_triplet: false, measures: [3, 202, 1, 103, 1, 101, 2, 202] };

describe('uploaded cover + strumming patterns in the editor model', () => {
  it('round-trips cover and patterns through draft <-> song payload', () => {
    const draft = { ...EMPTY_SONG_DRAFT, title: 'Mine', body: '[Verse]\nAm\nHi', coverImage: cover, strummings: [pattern] };
    const input = buildCreateSongInput(draft);
    expect(input.album_cover_url).toBe(cover);
    expect(input.strummings).toEqual([pattern]);
    const restored = draftFromSong({ id: 'user-1', title: 'Mine', artist: 'Me', album_cover_url: cover, strummings: [pattern], sections: [] });
    expect(restored.coverImage).toBe(cover);
    expect(restored.strummings).toEqual([pattern]);
  });

  it('does not capture catalog https covers as uploads', () => {
    const restored = draftFromSong({ id: 'x', title: 'T', artist: 'A', album_cover_url: 'https://example.com/c.jpg', sections: [] });
    expect(restored.coverImage).toBeUndefined();
  });

  it('validates cover data URLs and crop geometry', () => {
    expect(isCoverDataUrl(cover)).toBe(true);
    expect(isCoverDataUrl('data:image/gif;base64,AAAA')).toBe(false);
    expect(validAlbumCoverUrl(cover)).toBe(cover);
    expect(coverCropRect(1000, 600)).toEqual({ x: 200, y: 0, size: 600 });
  });

  it('cycles strum codes and resizes measures preserving strokes', () => {
    expect([202, 1, 101, 3, 103, 2].map(nextStrumCode)).toEqual([1, 101, 3, 103, 2, 202]);
    expect(slotsPerBar(8, true)).toBe(12);
    expect(resizeMeasures(pattern, 2)).toHaveLength(16);
    expect(resizeMeasures(pattern, 2).slice(0, 8)).toEqual(pattern.measures);
  });
});
