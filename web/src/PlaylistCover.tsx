import { useEffect, useState } from 'react';
import type { Playlist, Song } from './types';
import { api } from './api';
import { validAlbumCoverUrl } from './SongCover';
import './PlaylistCover.css';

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
    if (playlist.kind === 'user' && playlist.cover_content_type) api.playlistCover(playlist.id).then(({ data, contentType }) => { if (active) setCustom(`data:${contentType};base64,${data}`); }).catch(() => undefined);
    return () => { active = false; };
  }, [playlist.id, playlist.kind, playlist.cover_content_type]);

  if (custom) return <span className={`playlist-cover playlist-cover-${size}`}><img src={custom} alt="" /></span>;
  if (playlist.kind === 'liked') return <span className={`playlist-cover playlist-cover-${size} playlist-cover-liked`} aria-hidden="true">♥</span>;
  if (!available.length) return <span className={`playlist-cover playlist-cover-${size} playlist-cover-empty`} aria-hidden="true">♫</span>;

  return <span className={`playlist-cover playlist-cover-${size}${available.length >= 4 ? ' playlist-cover-grid' : ''}`} aria-hidden="true">
    {(available.length >= 4 ? available.slice(0, 4) : available.slice(0, 1)).map((url) =>
      <img key={url} src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => markFailed(url)} />)}
  </span>;
}
