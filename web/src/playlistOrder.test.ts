import { describe, expect, it } from 'vitest';
import { reorderPlaylistGroups } from './playlistOrder';

describe('playlist group reorder serialization', () => {
  it('moves every raw membership once while retaining variant order hidden by presentation', () => {
    const songs = [
      { id: 'catalog', title: 'Same Song', artist: 'Artist', search_source: 'catalog' as const },
      { id: 'ug', title: 'Same Song', artist: 'Artist', search_source: 'ultimate-guitar' as const },
      { id: 'tab4u', title: 'Same Song', artist: 'Artist', search_source: 'tab4u' as const },
      { id: 'other', title: 'Other', artist: 'Artist', search_source: 'catalog' as const },
    ];
    expect(reorderPlaylistGroups(songs, ['song:artist|same song', 'song:artist|other'], 0, 1)).toEqual(['other', 'catalog', 'ug', 'tab4u']);
  });
});
