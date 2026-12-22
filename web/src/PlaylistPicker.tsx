import { useEffect, useReducer, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api } from './api';
import { closedPlaylistPicker, createPlaylistWithSong, matchingPlaylists, reducePlaylistPicker } from './playlistPickerLogic';
import type { Playlist, Song } from './types';
import { DialogBackdrop } from './DialogBackdrop';
import './playlist-picker.css';

type Props = {
  song: Song;
  playlists: Playlist[];
  onRefresh: () => void | Promise<void>;
  onError: (message: string) => void;
  onSelection?: () => void;
  inline?: boolean;
  trigger?: ReactNode;
};

/** Adds a song to an existing or newly created playlist from any song action surface. */
export function PlaylistPicker({ song, playlists, onRefresh, onError, onSelection, inline = false, trigger = '+' }: Props) {
  const [state, dispatch] = useReducer(reducePlaylistPicker, closedPlaylistPicker);
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)');
    const update = () => setMobile(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const available = playlists.filter(playlist => playlist.kind === 'user' && playlist.id !== 'liked');
  const matches = matchingPlaylists(available, query);

  useEffect(() => {
    if (!state.open) {
      setName('');
      setQuery('');
      return;
    }
    const dismissOutside = (event: PointerEvent) => {
      if (mobile && !inline) return;
      if (!container.current?.contains(event.target as Node)) dispatch('dismiss');
    };
    const dismissWithEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dispatch('dismiss');
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissWithEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissWithEscape);
    };
  }, [state.open, mobile, inline]);

  const announce = (playlistName: string) => window.dispatchEvent(new CustomEvent('chords:playlist-added', { detail: playlistName }));
  const add = async (playlistId: string) => {
    if (pending) return;
    setPending(true);
    try {
      await api.addSong(playlistId, song.id, song);
      announce(available.find(playlist => playlist.id === playlistId)?.name ?? 'playlist');
      dispatch('dismiss');
      onSelection?.();
      void onRefresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not add this song.');
    } finally { setPending(false); }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || pending) return;
    setPending(true);
    try {
      const playlist = await createPlaylistWithSong(api, name, song);
      announce(playlist.name);
      setName('');
      dispatch('dismiss');
      onSelection?.();
      void onRefresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not create this playlist.');
    } finally {
      setPending(false);
    }
  };

  const menu = state.open ? <div className="add-menu" role="dialog" aria-modal={mobile && !inline ? true : undefined} aria-label="Add to playlist">
      {state.creating ? <form className="playlist-picker-form" onSubmit={create}>
        <label htmlFor={`new-playlist-name-${song.id}`}>New playlist name</label>
        <input id={`new-playlist-name-${song.id}`} autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)} />
        <div><button type="button" disabled={pending} onClick={() => dispatch('cancel-create')}>Back</button><button className="playlist-picker-save" disabled={pending || !name.trim()}>{pending ? 'Creating…' : 'Create & add'}</button></div>
      </form> : <>
        {available.length > 6 && <input className="playlist-picker-search" type="search" aria-label="Search playlists" placeholder="Search playlists" value={query} onChange={event => setQuery(event.currentTarget.value)} />}
        <div className="playlist-picker-list">{matches.map(playlist => <button type="button" key={playlist.id} disabled={pending} onClick={() => void add(playlist.id)}>{playlist.name}</button>)}</div>
        {available.length > 0 && matches.length === 0 && <small>No playlists match.</small>}
        {!available.length && <small>No playlists yet.</small>}
        <button type="button" className="playlist-picker-create" onClick={() => dispatch('start-create')}>+ Create new playlist</button>
      </>}
    </div> : null;

  return <div className={`playlist-picker${inline ? ' playlist-picker-inline' : ''}`} ref={container}>
    <button className="playlist-picker-trigger" type="button" aria-label="Add to playlist" aria-haspopup="dialog" aria-expanded={state.open} onClick={() => dispatch('toggle')}>{trigger}</button>
    {menu && (mobile && !inline
      ? <DialogBackdrop close={() => dispatch('dismiss')}>{menu}</DialogBackdrop>
      : menu)}
  </div>;
}
