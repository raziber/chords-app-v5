import { describe, expect, it } from 'vitest';
import { playlistCoverUrls } from './PlaylistCover';
import type { Song } from '../../lib/types';

const song = (id: string, cover?: string): Song => ({ id, title: id, artist: 'Artist', album_cover_url: cover });

describe('playlistCoverUrls', () => {
  it('keeps the first four distinct valid covers', () => {
    expect(playlistCoverUrls([
      song('1', 'https://img.example/one.jpg'), song('2', 'https://img.example/one.jpg'),
      song('3', 'not-a-url'), song('4', 'https://img.example/two.jpg'),
      song('5', 'https://img.example/three.jpg'), song('6', 'https://img.example/four.jpg'),
      song('7', 'https://img.example/five.jpg'),
    ])).toEqual(['https://img.example/one.jpg', 'https://img.example/two.jpg', 'https://img.example/three.jpg', 'https://img.example/four.jpg']);
  });
});
