import { describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({ api: {} }));

import { mergeUniqueSongs } from './SearchScreen';
import type { Song } from './types';

const song = (id: string): Song => ({ id, title: id, artist: 'Artist' });

describe('mergeUniqueSongs', () => {
  it('deduplicates both existing songs and duplicates within the incoming page', () => {
    expect(mergeUniqueSongs([song('a')], [song('a'), song('b'), song('b'), song('c')]).map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });
});
