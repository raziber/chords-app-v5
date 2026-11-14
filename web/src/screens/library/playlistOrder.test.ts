import { describe, expect, it } from 'vitest';
import { movePlaylistGroupKey, reorderPlaylistGroups, serializePlaylistGroupOrder } from './playlistOrder';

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

  it('serializes a locally edited group order with all variants', () => {
    const songs = [
      { id: 'one', title: 'One', artist: 'Artist', search_source: 'catalog' as const },
      { id: 'two-a', title: 'Two', artist: 'Artist', search_source: 'catalog' as const },
      { id: 'two-b', title: 'Two', artist: 'Artist', search_source: 'ultimate-guitar' as const },
    ];
    expect(serializePlaylistGroupOrder(songs, ['song:artist|two', 'song:artist|one'])).toEqual(['two-a', 'two-b', 'one']);
  });

  it('moves a dragged group live before or after the hovered row', () => {
    const keys = ['one', 'two', 'three'];
    expect(movePlaylistGroupKey(keys, 'one', 'three', true)).toEqual(['two', 'three', 'one']);
    expect(movePlaylistGroupKey(keys, 'three', 'one', false)).toEqual(['three', 'one', 'two']);
    expect(movePlaylistGroupKey(keys, 'missing', 'two', false)).toBe(keys);
  });
});
