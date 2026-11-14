import { describe, expect, it } from 'vitest';
import { recommendSimilarSongs } from './recommendations';
import type { Song } from '../types';

const song = (id: string, artist = 'Artist'): Song => ({ id, title: `Song ${id}`, artist, type: 'Chords', tuning: 'Standard', tonality: 'C' });

describe('similar song recommendations', () => {
  it('balances familiar saved songs against songs the listener has not played', () => {
    const current = song('current');
    const known = song('known', 'Other Artist');
    const newSong = song('new', 'New Artist');
    const candidates = [known, newSong];
    const context = { history: [], playlistItems: [{ playlist_id: 'liked', song_id: 'known' }], discovery: 0, discoverySongIds: ['known', 'new'] };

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
  it('keeps same-artist songs in their own section and discovers outside the library', () => {
    const current = song('current');
    const more = song('more');
    const different = song('catalog', 'Different Artist');
    expect(recommendSimilarSongs(current, [current, more, different], {
      history: [], playlistItems: [], discovery: 50, discoverySongIds: ['current', 'more', 'catalog'],
    }).map(item => item.id)).toEqual(['catalog']);
  });

  it('uses curated artist connections even when the current version is absent', () => {
    const current = song('external');
    const anchor = song('catalog-anchor');
    const shared = song('shared', 'Related Artist');
    expect(recommendSimilarSongs(current, [anchor, shared], {
      history: [], playlistItems: [{ playlist_id: 'catalog:collection', song_id: 'catalog-anchor' }, { playlist_id: 'catalog:collection', song_id: 'shared' }], discovery: 50,
    }).map(item => item.id)).toEqual(['shared']);
  });

});
