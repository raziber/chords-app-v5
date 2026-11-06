import { useEffect, useRef, type ReactNode } from 'react';
import { PlaylistPicker } from './PlaylistPicker';
import { SongCover } from './SongCover';
import type { Playlist, Song } from './types';

type Interaction = { type: 'pointerdown'; inside: boolean } | { type: 'keydown'; key: string };

export function shouldDismissSongActionsMenu(interaction: Interaction): boolean {
  return interaction.type === 'pointerdown' ? !interaction.inside : interaction.key === 'Escape';
}

type Props = {
  song: Song;
  playlists: Playlist[];
  refreshLibrary: () => void | Promise<void>;
  onError: (message: string) => void;
  addToQueue: (song: Song) => void;
  otherVersions?: Song[];
  openVersion?: (song: Song) => void;
  className?: string;
  liked?: boolean;
  onToggleLike?: () => void;
  onViewArtist?: () => void;
  children?: (close: () => void) => ReactNode;
};

/** Provides consistent song-card actions and dismissal behavior across every song list. */
export function SongActionsMenu({ song, playlists, refreshLibrary, onError, addToQueue, otherVersions = [], openVersion, className = '', liked, onToggleLike, onViewArtist, children }: Props) {
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => { if (menu.current) menu.current.open = false; };

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const current = menu.current;
      if (current?.open && shouldDismissSongActionsMenu({ type: 'pointerdown', inside: current.contains(event.target as Node) })) close();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (menu.current?.open && shouldDismissSongActionsMenu({ type: 'keydown', key: event.key })) {
        close();
        menu.current?.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

  return <details ref={menu} className={`song-versions-menu${className ? ` ${className}` : ''}`}>
    <summary aria-label={`Actions for ${song.title}`}>⋮</summary>
    <div className="song-actions-backdrop" aria-hidden="true" onClick={close} />
    <div className="song-actions-panel">
      <div className="song-actions-heading"><SongCover title={song.title} url={song.album_cover_url}/><div><strong>{song.title}</strong><small>{song.artist}</small></div></div>
      {onToggleLike && <button type="button" className="song-action-like" onClick={() => { close(); onToggleLike(); }}>{liked ? 'Remove from liked songs' : 'Add to liked songs'}</button>}
      <PlaylistPicker song={song} playlists={playlists} onRefresh={refreshLibrary} onError={onError} onSelection={close} inline trigger="Add to playlist" />
      <button type="button" className="song-action-queue" onClick={() => { close(); addToQueue(song); }}>Add song to queue</button>
      {onViewArtist && <button type="button" className="song-action-artist" onClick={() => { close(); onViewArtist(); }}>View artist</button>}
      {otherVersions.length > 0 && <><strong>Other versions</strong>{otherVersions.map(version => <button type="button" className="song-action-version" key={`${version.search_source}-${version.id}`} onClick={() => { close(); openVersion?.(version); }}><span>{version.type || 'Chords'}{version.tonality ? ` · ${version.tonality}` : ''}</span><small>{version.votes ?? 0} votes</small></button>)}</>}
      {children?.(close)}
    </div>
  </details>;
}
