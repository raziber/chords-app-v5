import type { Song } from '../types';

/** Returns a normalized provider URL when it can safely identify a song. */
export function normalizedSourceUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    const supported = url.hostname === 'www.tab4u.com' || url.hostname === 'ultimate-guitar.com' || url.hostname.endsWith('.ultimate-guitar.com');
    if (!supported) return undefined;
    url.hash = '';
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith('utm_') || key === 'ref' || key === 'app') url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.toString();
  } catch { return undefined; }
}

/** Returns the identity used to deduplicate songs across paginated results. */
export function songIdentity(song: Song): string {
  return normalizedSourceUrl(song.source_url) ?? `id:${song.id}`;
}

/** Appends a page while preserving first-seen order and removing repeated songs. */
export function mergeUniqueSongs(current: Song[], incoming: Song[]): Song[] {
  const known = new Set(current.map(songIdentity));
  return [...current, ...incoming.filter(song => {
    const key = songIdentity(song);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  })];
}
