import { describe, expect, it } from 'vitest';
import { validAlbumCoverUrl } from './SongCover';

describe('validAlbumCoverUrl', () => {
  it('accepts web image URLs', () => {
    expect(validAlbumCoverUrl('https://cdn.example.com/cover.jpg')).toBe('https://cdn.example.com/cover.jpg');
  });

  it('rejects missing, malformed, and non-web URLs', () => {
    expect(validAlbumCoverUrl()).toBeUndefined();
    expect(validAlbumCoverUrl('not a URL')).toBeUndefined();
    expect(validAlbumCoverUrl('javascript:alert(1)')).toBeUndefined();
  });
});
