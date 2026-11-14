import { describe, expect, it } from 'vitest';
import { artistAliases, artistSongSourceLabel, mergeArtistSongs, normalizedArtist, preferredArtistSongs, songsByArtist } from './ArtistScreen';
import type { Song } from '../../lib/types';

const song = (id: string, artist: string): Song => ({ id, title: `Song ${id}`, artist });

describe('artist song selection', () => {
  it('uses an empty alias list when an artist response has no metadata', () => {
    expect(artistAliases(undefined)).toEqual([]);
  });

  it('matches artist names without case or whitespace differences', () => {
    const results = [song('1', '  The   Band '), song('2', 'the band'), song('3', 'The Bandits')];

    expect(songsByArtist(results, 'THE BAND').map(item => item.id)).toEqual(['1', '2']);
    expect(normalizedArtist('  The   Band ')).toBe('the band');
  });

  it('normalizes accents, punctuation, and Unicode consistently for artist aliases', () => {
    expect(normalizedArtist('Beyoncé & Jay-Z')).toBe('beyonce jay z');
    expect(normalizedArtist('שלום—עולם!')).toBe('שלום עולם');
    expect(songsByArtist([song('1', 'Beyonce Jay Z')], 'Beyoncé & Jay-Z')).toHaveLength(1);
  });

  it('omits only the open song ID from reader recommendations', () => {
    const current = { ...song('current', 'Artist'), title: 'Same Song' };
    const alternateVersion = { ...song('alternate', 'artist'), title: ' same   song ' };
    const next = song('next', 'Artist');

    expect(songsByArtist([current, alternateVersion, next], 'Artist', current)).toEqual([alternateVersion, next]);
  });

  it('keeps the most-voted version when results share a song ID', () => {
    const low = { ...song('same-id', 'Artist'), title: 'Low votes', votes: 4 };
    const high = { ...song('same-id', 'Artist'), title: 'High votes', votes: 99 };
    const other = { ...song('other-id', 'Artist'), votes: 12 };

    expect(preferredArtistSongs([low, other, high])).toEqual([high, other]);
    expect(songsByArtist([low, high, other], 'Artist')).toEqual([high, other]);
  });

  it('keeps same-ID songs from separate sources and matches canonical aliases exactly', () => {
    const catalog = { ...song('42', 'Stage Name'), search_source: 'catalog' as const };
    const ug = { ...song('42', 'Stage Name'), search_source: 'ultimate-guitar' as const, source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-42' };
    const tab4u = { ...song('8', 'אמן במה'), search_source: 'tab4u' as const, source_url: 'https://www.tab4u.com/tabs/songs/8_song.html' };

    expect(songsByArtist([catalog, ug, tab4u, song('9', 'Stage Name Jr')], 'Artist', undefined, ['Stage Name', 'אמן במה']).map(item => item.search_source)).toEqual(['catalog', 'ultimate-guitar', 'tab4u']);
  });

  it('excludes the current provider tab by URL without excluding a catalog song sharing its ID', () => {
    const current = { ...song('42', 'Artist'), search_source: 'ultimate-guitar' as const, source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-42' };
    const catalog = { ...song('42', 'Artist'), search_source: 'catalog' as const };
    expect(songsByArtist([current, catalog], 'Artist', current).map(item => item.search_source)).toEqual(['catalog']);
  });

  it('shows merged source attributions rather than only the primary source', () => {
    const merged = { ...song('merged', 'Artist'), search_source: 'catalog' as const, source_attributions: ['catalog', 'ultimate-guitar', 'tab4u'] as Song['source_attributions'] };
    expect(artistSongSourceLabel(merged)).toBe('Catalog · Ultimate Guitar · Tab4U');
    expect(artistSongSourceLabel(song('legacy', 'Artist'))).toBe('Catalog');
  });

  it('merges cross-page URL duplicates, prefers catalog data, and retains merged attributions', () => {
    const ug = { ...song('provider-id', 'Artist'), title: 'UG title', search_source: 'ultimate-guitar' as const, source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-10/' };
    const catalog = { ...song('catalog-id', 'Artist'), title: 'Catalog title', search_source: 'catalog' as const, source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-10' };
    const version = { ...song('version-id', 'Artist'), title: 'Different version', search_source: 'ultimate-guitar' as const, source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-10-tab-11' };

    const merged = mergeArtistSongs([ug], [catalog, version]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ id: 'catalog-id', title: 'Catalog title', source_attributions: ['ultimate-guitar', 'catalog'] });
    expect(merged[1]).toBe(version);
  });
});
