import { describe, expect, it } from 'vitest';
import { normalizedArtist, preferredArtistSongs, songsByArtist } from './ArtistScreen';
import type { Song } from './types';

const song = (id: string, artist: string): Song => ({ id, title: `Song ${id}`, artist });

describe('artist song selection', () => {
  it('matches artist names without case or whitespace differences', () => {
    const results = [song('1', '  The   Band '), song('2', 'the band'), song('3', 'The Bandits')];

    expect(songsByArtist(results, 'THE BAND').map(item => item.id)).toEqual(['1', '2']);
    expect(normalizedArtist('  The   Band ')).toBe('the band');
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
});
