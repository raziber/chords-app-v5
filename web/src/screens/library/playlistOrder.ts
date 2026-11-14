import { songGroupKey } from '../../lib/songs/songGroups';
import type { Song } from '../../lib/types';

/** Serializes a visible group move without losing source variants hidden by result presentation. */
export function reorderPlaylistGroups(songs: Song[], visibleGroupKeys: string[], from: number, to: number): string[] {
  if (from < 0 || to < 0 || from >= visibleGroupKeys.length || to >= visibleGroupKeys.length || from === to) return songs.map(song => song.id);
  const keys = [...visibleGroupKeys];
  const [moved] = keys.splice(from, 1); keys.splice(to, 0, moved);
  return serializePlaylistGroupOrder(songs, keys);
}

/** Serializes visible groups while retaining every hidden source variant. */
export function serializePlaylistGroupOrder(songs: Song[], visibleGroupKeys: string[]): string[] {
  const byKey = new Map<string, Song[]>();
  songs.forEach(song => {
    const key = songGroupKey(song);
    byKey.set(key, [...(byKey.get(key) ?? []), song]);
  });
  const visible = new Set(visibleGroupKeys);
  const hidden = [...byKey.keys()].filter(key => !visible.has(key));
  return [...visibleGroupKeys, ...hidden].flatMap(key => byKey.get(key) ?? []).map(song => song.id);
}

/** Places the dragged group before or after the row currently under the pointer. */
export function movePlaylistGroupKey(groupKeys: string[], draggedKey: string, targetKey: string, after: boolean): string[] {
  const from = groupKeys.indexOf(draggedKey);
  const target = groupKeys.indexOf(targetKey);
  if (from < 0 || target < 0 || draggedKey === targetKey) return groupKeys;
  const next = [...groupKeys];
  next.splice(from, 1);
  const targetAfterRemoval = next.indexOf(targetKey);
  next.splice(targetAfterRemoval + (after ? 1 : 0), 0, draggedKey);
  return next;
}
