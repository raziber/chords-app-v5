/** Groups repeated song results so lists can show one primary version and keep the rest. */
import { normalizedSourceUrl } from './songIdentity';
import type { Song } from '../types';

export type SongResultGroup = { primary: Song; variants: Song[] };

const UG_TRAILING_SEGMENT = /-(?:ver-\d+|\d+|chords|tab|tabs|bass|ukulele|official|tab-pro|pro|guitar-pro|power|drums|video)$/i;

/** Identifies versions of the same song across catalog and provider results. */
export function songGroupKey(song: Song): string {
  const title = song.title.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  const artist = song.artist.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  if (title && artist) return `song:${artist}|${title}`;
  const sourceUrl = normalizedSourceUrl(song.source_url);
  if (sourceUrl) {
    const tabIndex = sourceUrl.indexOf('/tab/');
    if (tabIndex >= 0) {
      let slug = sourceUrl.slice(tabIndex).split(/[?#]/, 1)[0];
      while (UG_TRAILING_SEGMENT.test(slug)) slug = slug.replace(UG_TRAILING_SEGMENT, '');
      return `ug:${slug.toLocaleLowerCase()}`;
    }
  }
  return `id:${song.id}`;
}

/** Collapses versions into one row, preferring catalog data and the highest vote count. */
export function groupSongResults(results: Song[]): SongResultGroup[] {
  const groups = new Map<string, Song[]>();
  results.forEach(song => {
    const key = songGroupKey(song);
    groups.set(key, [...(groups.get(key) ?? []), song]);
  });
  return [...groups.values()].map(variants => {
    const catalogVariants = variants.filter(song => song.search_source === 'catalog');
    const preferredVariants = catalogVariants.length > 0 ? catalogVariants : variants;
    const sorted = [...preferredVariants].sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0) || (a.type ?? '').localeCompare(b.type ?? ''));
    return { primary: sorted[0], variants: sorted };
  });
}
