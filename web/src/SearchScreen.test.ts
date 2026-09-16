import { describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({ api: {} }));

import { liveSearchFailureMessage, liveSearchProvider, mergeUniqueSongs, normalizedSourceUrl, ultimateGuitarSearchUrl } from './SearchScreen';
import type { Song } from './types';

const song = (id: string): Song => ({ id, title: id, artist: 'Artist' });

describe('mergeUniqueSongs', () => {
  it('deduplicates both existing songs and duplicates within the incoming page', () => {
    expect(mergeUniqueSongs([song('a')], [song('a'), song('b'), song('b'), song('c')]).map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps the cached result when a live UG result has the same normalized source URL', () => {
    const cached = { ...song('aws-hash'), source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-chords-12/' };
    const live = { ...song('12'), source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-chords-12#comments' };
    expect(mergeUniqueSongs([cached], [live])).toEqual([cached]);
    expect(normalizedSourceUrl(cached.source_url)).toBe(normalizedSourceUrl(live.source_url));
  });

  it('deduplicates Tab4U URLs using the same source-neutral identity', () => {
    const cached = { ...song('cached'), source_url: 'https://www.tab4u.com/tabs/songs/241_song.html#x' };
    const live = { ...song('241'), source_url: 'https://www.tab4u.com/tabs/songs/241_song.html' };
    expect(mergeUniqueSongs([cached], [live])).toEqual([cached]);
  });
});

describe('ultimateGuitarSearchUrl', () => {
  it('builds an outbound title search URL with an encoded, trimmed query', () => {
    expect(ultimateGuitarSearchUrl('  Hello & Goodbye /  ')).toBe(
      'https://www.ultimate-guitar.com/search.php?search_type=title&value=Hello%20%26%20Goodbye%20%2F',
    );
  });
});

describe('liveSearchProvider', () => {
  it('routes Hebrew searches to Tab4U and other searches to Ultimate Guitar', () => {
    expect(liveSearchProvider('אקדח')).toBe('tab4u');
    expect(liveSearchProvider('Wonderwall')).toBe('ultimate-guitar');
  });
});

describe('liveSearchFailureMessage', () => {
  it('does not claim a query has no matches when only the catalog completed', () => {
    expect(liveSearchFailureMessage(true)).toBe(
      'Ultimate Guitar search is unavailable right now. Try the direct UG link below.',
    );
    expect(liveSearchFailureMessage(false)).toBe(
      'Search is unavailable right now. Try the direct UG link below.',
    );
  });
});
