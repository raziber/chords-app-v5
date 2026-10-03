import { describe, expect, it } from 'vitest';
import { recommendSimilarSongs } from './recommendations';
import type { Song } from './types';

const song = (id: string, artist = 'Artist'): Song => ({ id, title: `Song ${id}`, artist, type: 'Chords', tuning: 'Standard', tonality: 'C' });

describe('similar song recommendations', () => {
  it('balances familiar saved songs against songs the listener has not played', () => {
    const current = song('current');
    const known = song('known');
    const newSong = song('new');
    const candidates = [known, newSong];
    const context = { history: [], playlistItems: [{ playlist_id: 'liked', song_id: 'known' }], discovery: 0 };

    expect(recommendSimilarSongs(current, candidates, context).map(item => item.id)).toEqual(['known', 'new']);
    expect(recommendSimilarSongs(current, candidates, { ...context, discovery: 100 }).map(item => item.id)).toEqual(['new', 'known']);
  });

  it('includes songs from a shared playlist, excludes unrelated songs, and omits the current song', () => {
    const current = song('current');
    const shared = song('shared', 'Different Artist');
    const unrelated = song('unrelated', 'Another Artist');
    const ranked = recommendSimilarSongs(current, [current, shared, unrelated], {
      history: [], playlistItems: [{ playlist_id: 'set-list', song_id: 'current' }, { playlist_id: 'set-list', song_id: 'shared' }], discovery: 100,
    });

    expect(ranked.map(item => item.id)).toEqual(['shared']);
  });
});
