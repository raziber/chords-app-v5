import { useEffect, useReducer, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api } from './api';
import { closedPlaylistPicker, createPlaylistWithSong, reducePlaylistPicker } from './playlistPickerLogic';
import type { Playlist, Song } from './types';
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
  const [pending, setPending] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const available = playlists.filter(playlist => playlist.kind === 'user' && playlist.id !== 'liked');

  useEffect(() => {
    if (!state.open) {
      setName('');
      return;
    }
    const dismissOutside = (event: PointerEvent) => {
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
  }, [state.open]);

  const add = async (playlistId: string) => {
    dispatch('dismiss');
    onSelection?.();
    try {
      await api.addSong(playlistId, song.id, song);
      void onRefresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not add this song.');
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || pending) return;
    setPending(true);
    try {
      await createPlaylistWithSong(api, name, song);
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

  return <div className={`playlist-picker${inline ? ' playlist-picker-inline' : ''}`} ref={container}>
    <button className="playlist-picker-trigger" type="button" aria-label="Add to playlist" aria-haspopup="dialog" aria-expanded={state.open} onClick={() => dispatch('toggle')}>{trigger}</button>
    {state.open && <div className="add-menu" role="dialog" aria-label="Add to playlist">
      {state.creating ? <form className="playlist-picker-form" onSubmit={create}>
        <label htmlFor={`new-playlist-name-${song.id}`}>New playlist name</label>
        <input id={`new-playlist-name-${song.id}`} autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)} />
        <div><button type="button" disabled={pending} onClick={() => dispatch('cancel-create')}>Back</button><button className="playlist-picker-save" disabled={pending || !name.trim()}>{pending ? 'Creating…' : 'Create & add'}</button></div>
      </form> : <>
        {available.map(playlist => <button type="button" key={playlist.id} onClick={() => void add(playlist.id)}>Add to {playlist.name}</button>)}
        {!available.length && <small>No playlists yet.</small>}
        <button type="button" className="playlist-picker-create" onClick={() => dispatch('start-create')}>+ Create new playlist</button>
      </>}
    </div>}
  </div>;
}
