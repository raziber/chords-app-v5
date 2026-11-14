import { HeartIcon } from '../../components/icons';
import { useEffect, useState } from 'react';
import type { Playlist, Song } from '../../lib/types';
import { api } from '../../lib/api';
import { validAlbumCoverUrl } from '../../components/SongCover';
import './PlaylistCover.css';
import { placeholderGradient } from '../../lib/preferences/placeholderGradient';

export function playlistCoverUrls(songs: Song[]): string[] {
  return [...new Set(songs.map((song) => validAlbumCoverUrl(song.album_cover_url)).filter((url): url is string => Boolean(url)))].slice(0, 4);
}

export function PlaylistCover({ playlist, songs, size = 'row' }: { playlist: Playlist; songs: Song[]; size?: 'small' | 'row' | 'large' }) {
  const urls = playlistCoverUrls(songs);
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const available = urls.filter((url) => !failed.has(url));
  const markFailed = (url: string) => setFailed((current) => new Set(current).add(url));
  const [custom, setCustom] = useState<string>();
  useEffect(() => {
    let active = true;
    setCustom(undefined);
    let objectUrl: string | undefined;
    if ((playlist.kind === 'user' || playlist.kind === 'saved') && playlist.cover_content_type && playlist.cover_revision) api.playlistCover(playlist.id, playlist.cover_revision, playlist.owner_id, playlist.share_id ?? undefined).then((blob) => { objectUrl = URL.createObjectURL(blob); if (active) setCustom(objectUrl); else URL.revokeObjectURL(objectUrl); }).catch(() => undefined);
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [playlist.id, playlist.kind, playlist.owner_id, playlist.share_id, playlist.cover_content_type, playlist.cover_revision]);

  if (custom) return <span className={`playlist-cover playlist-cover-${size}`}><img src={custom} alt="" /></span>;
  if (playlist.kind === 'liked') return <span className={`playlist-cover playlist-cover-${size} playlist-cover-liked`} aria-hidden="true"><HeartIcon /></span>;
  if (!available.length) return <span className={`playlist-cover playlist-cover-${size} playlist-cover-empty`} style={{ background: placeholderGradient(playlist.id) }} aria-hidden="true">♫</span>;

  return <span className={`playlist-cover playlist-cover-${size}${available.length >= 4 ? ' playlist-cover-grid' : ''}`} aria-hidden="true">
    {(available.length >= 4 ? available.slice(0, 4) : available.slice(0, 1)).map((url) =>
      <img key={url} src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => markFailed(url)} />)}
  </span>;
}
