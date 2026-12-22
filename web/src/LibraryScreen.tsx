import { DialogBackdrop } from './DialogBackdrop';
import { BackButton, ErrorMessage } from './SharedUI';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, api } from './api';
import { ArtistCover } from './ArtistCover';
import { likedSongIds, likedSourcesForSong } from './likedSongs';
import { PlaylistCover } from './PlaylistCover';
import { duplicatePlaylist as createPlaylistCopy, transferPlaylistSongs } from './playlistMutations';
import { groupSongResults, songGroupKey } from './SearchScreen';
import { movePlaylistGroupKey, serializePlaylistGroupOrder } from './playlistOrder';
import { ActionMenu, SongActionsMenu } from './SongActionsMenu';
import { SongCard } from './SongCard';
import { SwipeableSongRow } from './SwipeableSongRow';
import { useSongListView } from './songListView';
import type { Playlist, PlaylistItem, SavedArtist, Song } from './types';
import './search-library.css';
import './playlist-bulk.css';
import './playlist-description.css';

type LibraryData = { playlists: Playlist[]; items: PlaylistItem[]; songs: Song[]; artists?: SavedArtist[] };
type LibraryScreenProps = { data: LibraryData; refresh: () => void | Promise<void>; openSong: (song: Song, fallback?: Song[], source?: string) => void; openDraft?: (song: Song) => void; openDraftInReader?: (song: Song) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; onDeleteSong?: (song: Song) => void; onEditSong?: (song: Song) => void; onCreateSong?: () => void; selectedPlaylistId?: string; sharedPlaylistId?: string; openPlaylist: (playlistId: string) => void; openSharedPlaylist?: (shareId: string) => void; closePlaylist: () => void };
const likedPlaylist: Playlist = { id: 'liked', name: 'Liked Songs', description: '', kind: 'liked' };

/** Resolves which playlist management controls are available in a personal or shared view. */
export function playlistManagementAccess(playlist: Playlist, shared: boolean) {
  return {
    canEdit: !shared || Boolean(playlist.can_edit),
    isOwner: !shared || Boolean(playlist.is_owner),
  };
}

export function LibraryScreen({ data, refresh, openSong, openDraft = openSong, openDraftInReader = openSong, openArtist, addToQueue, onDeleteSong = () => undefined, onEditSong, onCreateSong, selectedPlaylistId, sharedPlaylistId, openPlaylist, openSharedPlaylist = () => undefined, closePlaylist }: LibraryScreenProps) {
  const [dialog, setDialog] = useState<{ mode: 'create' } | { mode: 'edit'; playlist: Playlist }>();
  const [sharing, setSharing] = useState<Playlist>();
  const [sharedData, setSharedData] = useState<LibraryData>();
  const [sharedLoading, setSharedLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [undo, setUndo] = useState<{ playlistId: string; songId: string; songTitle: string }>();

  const loadShared = async (signal?: AbortSignal) => {
    if (!sharedPlaylistId) { setSharedData(undefined); return; }
    setSharedLoading(true);
    try { const result = await api.sharedPlaylist(sharedPlaylistId, signal); if (!signal?.aborted) { setSharedData({ playlists: [result.playlist], items: result.items, songs: result.songs }); setError(undefined); } }
    catch (cause) { if (!signal?.aborted) { if (cause instanceof ApiError && (cause.status === 403 || cause.status === 404)) setSharedData(undefined); setError(cause instanceof Error ? cause.message : 'Could not load this shared playlist.'); } }
    finally { if (!signal?.aborted) setSharedLoading(false); }
  };
  useEffect(() => {
    const controller = new AbortController();
    void loadShared(controller.signal);
    if (!sharedPlaylistId) return () => controller.abort();
    const refreshTimer = window.setInterval(() => void loadShared(controller.signal), 30_000);
    return () => { window.clearInterval(refreshTimer); controller.abort(); };
  }, [sharedPlaylistId]);
  const refreshCurrent = async () => { await refresh(); if (sharedPlaylistId) await loadShared(); };

  const playlists = [data.playlists.find(playlist => playlist.id === likedPlaylist.id) ?? likedPlaylist,
    ...data.playlists.filter(playlist => playlist.id !== likedPlaylist.id && playlist.kind !== 'liked')];
  const selected = sharedPlaylistId ? sharedData?.playlists[0] : playlists.find((playlist) => playlist.id === selectedPlaylistId);
  const songsFor = (playlistId: string) => {
    const ids = playlistId === 'liked' ? likedSongIds(data.playlists, data.items)
      : new Set(data.items.filter((item) => item.playlist_id === playlistId).map((item) => item.song_id));
    const order = new Map(data.items.filter((item) => item.playlist_id === playlistId).map((item, index) => [item.song_id, item.order ?? index]));
    return data.songs.filter((song) => ids.has(song.id)).sort((left, right) => (order.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(right.id) ?? Number.MAX_SAFE_INTEGER) || left.id.localeCompare(right.id));
  };
  const selectedSongs = useMemo(() => sharedPlaylistId ? (sharedData?.songs ?? []) : selected ? songsFor(selected.id) : [], [data, selected, sharedData, sharedPlaylistId]);
  const publishedUserSongs = useMemo(() => data.songs.filter((song) => song.user_owned && song.status !== 'draft'), [data.songs]);
  const draftUserSongs = useMemo(() => data.songs.filter((song) => song.user_owned && song.status === 'draft'), [data.songs]);
  const createdSongCount = publishedUserSongs.length + draftUserSongs.length;

  const run = async (action: () => Promise<void>): Promise<boolean> => {
    setPending(true);
    setError(undefined);
    try {
      await action();
      await refreshCurrent();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That change could not be saved.');
      return false;
    } finally {
      setPending(false);
    }
  };

  const removeFromPlaylist = async (playlistId: string, song: Song) => {
    if (playlistId === 'liked') {
      for (const sourceId of likedSourcesForSong(data.playlists, data.items, song.id)) await api.removeSong(sourceId, song.id);
    } else await api.removeSong(playlistId, song.id, selected?.owner_id, selected?.share_id ?? undefined);
  };

  const removeSong = (playlistId: string, song: Song) => void run(async () => {
    await removeFromPlaylist(playlistId, song);
    setUndo({ playlistId, songId: song.id, songTitle: song.title });
  });

  const duplicate = async (playlist: Playlist, songs: Song[]) => {
    let copy: Playlist | undefined;
    const succeeded = await run(async () => { copy = await createPlaylistCopy(api, playlist.name, songs); });
    if (succeeded && copy) openPlaylist(copy.id);
  };

  const bulkEdit = (source: Playlist, targetId: string | undefined, songs: Song[], mode: 'remove' | 'copy' | 'move') => run(async () => {
    if (mode === 'remove') {
      for (const song of songs) await removeFromPlaylist(source.id, song);
      return;
    }
    if (!targetId) throw new Error('Choose a destination playlist.');
    if (targetId === 'liked' && !data.playlists.some(playlist => playlist.id === 'liked')) await api.createPlaylist('Liked Songs', 'liked');
    await transferPlaylistSongs({ client: api, targetId, songs, removeSource: mode === 'move' ? song => removeFromPlaylist(source.id, song) : undefined });
  });

  const restoreSong = () => {
    if (!undo) return;
    const item = undo;
    void run(async () => {
      await api.addSong(item.playlistId, item.songId);
      setUndo(undefined);
    });
  };

  const deletePlaylist = (playlist: Playlist) => {
    if (!window.confirm(`Delete “${playlist.name}”? Songs themselves will stay in your library.`)) return;
    void run(async () => {
      await api.deletePlaylist(playlist.id);
      if (selectedPlaylistId === playlist.id) closePlaylist();
    });
  };

  const deleteUserSong = (song: Song) => {
    const isDraftSong = song.status === 'draft';
    const label = song.title || (isDraftSong ? 'Untitled draft' : 'Untitled');
    const prompt = isDraftSong
      ? `Delete draft “${label}”? This cannot be undone.`
      : `Delete “${label}”? It will also be removed from your playlists. This cannot be undone.`;
    if (!window.confirm(prompt)) return;
    void run(async () => {
      await api.deleteSong(song.id);
      onDeleteSong(song);
    });
  };

  const removeSavedPlaylist = (playlist: Playlist) => void run(async () => {
    if (!playlist.share_id) throw new Error('This saved playlist has no share link.');
    await api.removeSavedPlaylist(playlist.share_id);
  });
  const changeCover = (playlist: Playlist, file: File) => void run(async () => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG, or WebP image.');
    if (file.size > 2 * 1024 * 1024) throw new Error('Cover images must be 2 MiB or smaller.');
    const dataUrl = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Could not read that image.')); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(file); });
      await api.uploadPlaylistCover(playlist.id, file.type, dataUrl.split(',', 2)[1] || '', playlist.owner_id, playlist.share_id ?? undefined);
  });
  const removeCover = (playlist: Playlist) => void run(async () => { await api.removePlaylistCover(playlist.id, playlist.owner_id, playlist.share_id ?? undefined); });

  const content = sharedPlaylistId && !sharedData ? <div className="library-screen">{sharedLoading ? <p role="status">Loading shared playlist…</p> : <ErrorMessage message={error || 'This shared playlist could not be loaded.'} />}</div> : selected ? (
    <PlaylistDetail key={`${selected.id}:${sharedPlaylistId ?? ''}`} playlist={selected} songs={selectedSongs} shared={Boolean(sharedPlaylistId)} close={closePlaylist} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} removeSong={removeSong} reorder={(songIds) => run(async () => { await api.reorderPlaylist(selected.id, songIds, selected.revision, selected.owner_id, selected.share_id ?? undefined); })} duplicate={duplicate} bulkEdit={bulkEdit} deletePlaylist={deletePlaylist} changeCover={changeCover} removeCover={removeCover} pending={pending} error={error} playlists={playlists} refreshLibrary={refreshCurrent} onError={setError} edit={() => setDialog({ mode: 'edit', playlist: selected })} share={() => setSharing(selected)} saveShared={() => void run(async () => { if (!selected.share_id) throw new Error('This playlist has no share link.'); await api.saveSharedPlaylist(selected.share_id); })} />
  ) : <div className="library-screen">
    <div className="page-title"><h1>Library</h1><button type="button" className="pill" onClick={() => setDialog({ mode: 'create' })}>+ Playlist</button></div>
    {error && <ErrorMessage message={error} />}
    {(data.artists?.length ?? 0) > 0 && <section aria-labelledby="saved-artists-title"><div className="section-head"><h2 id="saved-artists-title">Saved artists</h2></div><ul>{data.artists!.map(artist => <li key={artist.key}><button type="button" className="saved-artist-open" onClick={() => openArtist(artist.name)}><ArtistCover artist={artist.name} className="saved-artist-avatar" /><span>{artist.name}</span></button><button type="button" disabled={pending} aria-label={`Remove ${artist.name} from saved artists`} onClick={() => void run(async () => { await api.removeSavedArtist(artist.key); })}>Remove</button></li>)}</ul></section>}
    <section aria-labelledby="library-created-songs-title">
      <div className="section-head"><h2 id="library-created-songs-title">My songs</h2>{createdSongCount > 0 && <i>{createdSongCount}</i>}{onCreateSong && <button type="button" className="pill library-new-song" onClick={onCreateSong}>+ New song</button>}</div>
      {draftUserSongs.length > 0 && <div className="library-song-group" aria-labelledby="library-drafts-title">
        <div className="library-subhead"><h3 id="library-drafts-title">Drafts</h3><i>{draftUserSongs.length}</i></div>
        <div className="song-list">{draftUserSongs.map((song) => {
          const displaySong = { ...song, title: song.title || 'Untitled draft', artist: song.artist || 'Original' };
          return (
            <div key={song.id} className="library-song is-draft">
              <SongCard song={displaySong} openSong={() => openDraftInReader(song)} openArtist={openArtist} />
              <div className="library-draft-actions">
                <button
                  type="button"
                  className="library-draft-edit"
                  aria-label={`Edit ${displaySong.title}`}
                  onClick={() => openDraft(song)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="library-draft-delete"
                  disabled={pending}
                  aria-label={`Delete ${displaySong.title}`}
                  onClick={() => deleteUserSong(song)}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}</div>
      </div>}
      {publishedUserSongs.length > 0 && <div className="library-song-group">
        {draftUserSongs.length > 0 && <div className="library-subhead"><h3>Saved</h3><i>{publishedUserSongs.length}</i></div>}
        <div className="song-list">{publishedUserSongs.map((song) => <SwipeableSongRow key={song.id} className="library-song" onSwipeQueue={() => addToQueue(song)}><SongCard song={song} openSong={() => openSong(song, publishedUserSongs, 'My songs')} openArtist={openArtist} /><SongActionsMenu song={song} playlists={playlists} refreshLibrary={refreshCurrent} onError={setError} addToQueue={addToQueue} className="playlist-song-menu">{close => <>{onEditSong && <button type="button" className="song-action-edit" onClick={() => { close(); onEditSong(song); }}>Edit song</button>}<button type="button" className="danger song-action-remove" disabled={pending} onClick={() => { close(); deleteUserSong(song); }}>Delete song</button></>}</SongActionsMenu></SwipeableSongRow>)}</div>
      </div>}
    </section>
    <section aria-labelledby="library-playlists-title"><div className="section-head"><h2 id="library-playlists-title">Playlists</h2></div>
    {!playlists.some(playlist => playlist.kind === 'user' || playlist.kind === 'saved') && <p className="library-hint">Create a playlist to collect songs for later.</p>}
    <div className="playlist-grid">
      {playlists.map((playlist) => { const songs = songsFor(playlist.id); return <PlaylistCard key={`${playlist.kind}:${playlist.id}`} playlist={playlist} songs={songs} open={() => playlist.kind === 'saved' && playlist.share_id ? openSharedPlaylist(playlist.share_id) : openPlaylist(playlist.id)} edit={() => setDialog({ mode: 'edit', playlist })} deletePlaylist={() => playlist.kind === 'saved' ? removeSavedPlaylist(playlist) : deletePlaylist(playlist)} pending={pending} />; })}
    </div></section>
  </div>;

  return <>
    {content}
    {undo && <div className="undo-bar" role="status"><span>Removed “{undo.songTitle}”</span><button type="button" disabled={pending} onClick={restoreSong}>Undo</button></div>}
    {dialog && <PlaylistMetadataDialog dialog={dialog} close={() => setDialog(undefined)} submit={(name, description) => void run(async () => {
      if (dialog.mode === 'create') await api.createPlaylist(name, 'user', description);
      else await api.updatePlaylist(dialog.playlist.id, { name, description }, dialog.playlist.owner_id, dialog.playlist.share_id ?? undefined);
      setDialog(undefined);
    })} pending={pending} />}
    {sharing && <PlaylistSharingDialog playlist={sharing} close={() => setSharing(undefined)} save={async settings => { const updated = await api.updatePlaylistSharing(sharing.id, settings); await refreshCurrent(); return updated; }} openShared={openSharedPlaylist} />}
  </>;
}

function PlaylistCard({ playlist, songs, open, edit, deletePlaylist, pending }: { playlist: Playlist; songs: Song[]; open: () => void; edit: () => void; deletePlaylist: () => void; pending: boolean }) {
  return <article className="playlist-card"><button type="button" className="playlist-open" onClick={open}><PlaylistCover playlist={playlist} songs={songs} /><span><strong>{playlist.name}</strong>{playlist.description && <small>{playlist.description}</small>}{playlist.kind === 'saved' && <small>Saved shared playlist</small>}<small>{songs.length} {songs.length === 1 ? 'song' : 'songs'}</small></span></button>{(playlist.kind === 'user' || playlist.kind === 'saved') && <ActionMenu className="playlist-card-menu" label={`Actions for ${playlist.name}`} heading={<><PlaylistCover playlist={playlist} songs={songs} /><div><strong>{playlist.name}</strong><small>Playlist</small></div></>}>
    {close => <>{playlist.kind === 'user' && <button type="button" className="song-action-version" onClick={() => { close(); edit(); }}>Edit playlist</button>}<button type="button" className="song-action-remove" disabled={pending} onClick={() => { close(); deletePlaylist(); }}>{playlist.kind === 'saved' ? 'Remove from library' : 'Delete playlist'}</button></>}
  </ActionMenu>}</article>;
}

function PlaylistDetail({ playlist, songs, shared, close, openSong, openArtist, addToQueue, removeSong, reorder, duplicate, bulkEdit, deletePlaylist, changeCover, removeCover, pending, error, playlists, refreshLibrary, onError, edit, share, saveShared }: { playlist: Playlist; songs: Song[]; shared: boolean; close: () => void; openSong: (song: Song, fallback?: Song[], source?: string) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; removeSong: (playlistId: string, song: Song) => void; reorder: (songIds: string[]) => Promise<boolean>; duplicate: (playlist: Playlist, songs: Song[]) => Promise<void>; bulkEdit: (source: Playlist, targetId: string | undefined, songs: Song[], mode: 'remove' | 'copy' | 'move') => Promise<boolean>; deletePlaylist: (playlist: Playlist) => void; changeCover: (playlist: Playlist, file: File) => void; removeCover: (playlist: Playlist) => void; pending: boolean; error?: string; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void; edit: () => void; share: () => void; saveShared: () => void }) {
  const [selecting, setSelecting] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [draftGroupKeys, setDraftGroupKeys] = useState<string[]>([]);
  const [draggedGroupKey, setDraggedGroupKey] = useState<string>();
  const [dragTargetKey, setDragTargetKey] = useState<string>();
  const [dragTargetAfter, setDragTargetAfter] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const targets = playlists.filter(candidate => candidate.id !== playlist.id && candidate.kind !== 'saved');
  const [targetId, setTargetId] = useState(targets[0]?.id ?? '');
  const allGroups = groupSongResults(songs);
  const songList = useSongListView(allGroups.map(group => group.primary), playlist.id, 'Playlist order');
  const groups = songList.songs.map(song => allGroups.find(group => group.primary === song)!);
  // The reader receives every membership in persisted playlist order, including versions hidden under a result group.
  const queue = songs;
  const selectedSongs = queue.filter(song => selectedIds.has(song.id));
  const narrowed = songList.isFiltered;
  const { canEdit, isOwner } = playlistManagementAccess(playlist, shared);
  const alreadySaved = Boolean(playlist.share_id && playlists.some(item => item.kind === 'saved' && item.share_id === playlist.share_id));
  const reorderEnabled = playlist.kind === 'user' && canEdit && !selecting && !narrowed && songList.isDefault;
  const groupKeys = allGroups.map(group => songGroupKey(group.primary));
  const displayedGroups = reordering ? draftGroupKeys.map(key => allGroups.find(group => songGroupKey(group.primary) === key)).filter((group): group is typeof allGroups[number] => Boolean(group)) : groups;
  const startReordering = () => { setDraftGroupKeys(groupKeys); setReordering(true); };
  const cancelReordering = () => { setDraftGroupKeys([]); setDraggedGroupKey(undefined); setDragTargetKey(undefined); setDragTargetAfter(false); setReordering(false); };
  const moveGroup = (from: number, to: number) => {
    if (!reordering || to < 0 || to >= draftGroupKeys.length || from === to) return;
    setDraftGroupKeys(current => { const next = [...current]; const [moved] = next.splice(from, 1); next.splice(to, 0, moved); return next; });
  };
  const moveDraggedGroup = (targetKey: string, after: boolean) => {
    if (!draggedGroupKey) return;
    setDraftGroupKeys(current => movePlaylistGroupKey(current, draggedGroupKey, targetKey, after));
  };
  const saveReordering = async () => { if (await reorder(serializePlaylistGroupOrder(songs, draftGroupKeys))) cancelReordering(); };
  const countLabel = narrowed ? `${groups.length} of ${queue.length} songs` : `${queue.length} ${queue.length === 1 ? 'song' : 'songs'}`;
  const showSaveShared = shared && !isOwner;
  const showSelectSongs = queue.length > 0 && canEdit;
  const showHeaderActions = !reordering && (showSaveShared || showSelectSongs);
  const toggleSong = (songId: string) => setSelectedIds(current => { const next = new Set(current); if (next.has(songId)) next.delete(songId); else next.add(songId); return next; });
  const stopSelecting = () => { setSelecting(false); setSelectedIds(new Set()); };
  const applyBulk = async (mode: 'remove' | 'copy' | 'move') => {
    if (!selectedSongs.length) return;
    if ((mode === 'remove' || mode === 'move') && !window.confirm(`${mode === 'move' ? 'Move' : 'Remove'} ${selectedSongs.length} selected ${selectedSongs.length === 1 ? 'song' : 'songs'}?`)) return;
    if (await bulkEdit(playlist, targetId || undefined, selectedSongs, mode)) stopSelecting();
  };
  const shownIds = groups.map(group => group.primary.id);
  const allShownSelected = shownIds.length > 0 && shownIds.every(id => selectedIds.has(id));

  return <div className="playlist-detail">
    <div className="playlist-detail-nav">
      <BackButton onClick={close}>Library</BackButton>
    </div>
    <div className="playlist-detail-header">
      <PlaylistCover playlist={playlist} songs={songs} size="large" />
      <div className="playlist-detail-info">
        <h1>{playlist.name}</h1>
        {playlist.description && <p className="playlist-detail-description">{playlist.description}</p>}
        <div className="playlist-detail-meta">
          <span className="playlist-detail-count">{countLabel}</span>
          {showHeaderActions && <div className="playlist-detail-actions">
            {showSaveShared && <button type="button" className="playlist-action-button" disabled={pending || alreadySaved} onClick={saveShared}>{alreadySaved ? 'Saved to library' : 'Save to library'}</button>}
          </div>}
        </div>
      </div>
      {!reordering && !selecting && <ActionMenu label="Playlist actions" className="playlist-detail-menu" heading={<><PlaylistCover playlist={playlist} songs={songs} /><div><strong>{playlist.name}</strong><small>Playlist</small></div></>}>
        {closeMenu => <>
          {groups.length > 1 && reorderEnabled && <button type="button" className="song-action-version" onClick={() => { closeMenu(); startReordering(); }}>Reorder songs</button>}
          <button type="button" className="song-action-version" disabled={pending} onClick={() => { closeMenu(); void duplicate(playlist, queue); }}>Duplicate</button>
          {playlist.kind === 'user' && canEdit && <><button type="button" className="song-action-version" onClick={() => { closeMenu(); edit(); }}>Edit playlist</button><label className="playlist-menu-cover song-action-version">Change cover<input type="file" accept="image/jpeg,image/png,image/webp" disabled={pending} onChange={event => { const file = event.currentTarget.files?.[0]; if (file) { closeMenu(); changeCover(playlist, file); } event.currentTarget.value = ''; }} /></label>{playlist.cover_content_type && <button type="button" className="song-action-version" disabled={pending} onClick={() => { closeMenu(); removeCover(playlist); }}>Remove cover</button>}</>}
          {playlist.kind === 'user' && isOwner && <><button type="button" className="song-action-version" disabled={pending} onClick={() => { closeMenu(); share(); }}>Sharing</button><button type="button" className="song-action-remove" disabled={pending} onClick={() => { closeMenu(); deletePlaylist(playlist); }}>Delete</button></>}
        </>}
      </ActionMenu>}
    </div>
    {reordering && <div className="playlist-reorder-session"><div className="playlist-reorder-instructions"><div><strong>Reorder songs</strong><small>Drag songs or use the arrows, then save.</small></div></div><div className="playlist-reorder-actions"><button type="button" className="playlist-reorder-cancel" disabled={pending} onClick={cancelReordering}>Cancel</button><button type="button" className="pill playlist-reorder-save" disabled={pending || draftGroupKeys.every((key, index) => key === groupKeys[index])} onClick={() => void saveReordering()}>{pending ? 'Saving...' : 'Save order'}</button></div></div>}
    {!reordering && songList.controls}
    {selecting && canEdit && <div className="bulk-playlist-actions" aria-label="Bulk playlist actions"><div><strong>{selectedIds.size} selected</strong><button type="button" onClick={() => setSelectedIds(current => { const next = new Set(current); shownIds.forEach(id => allShownSelected ? next.delete(id) : next.add(id)); return next; })}>{allShownSelected ? 'Clear shown' : 'Select all shown'}</button></div>{targets.length > 0 && <label><span>Destination</span><select value={targetId} onChange={event => setTargetId(event.currentTarget.value)}>{targets.map(target => <option key={target.id} value={target.id}>{target.name}</option>)}</select></label>}<div><button type="button" disabled={pending || !selectedSongs.length || !targetId} onClick={() => void applyBulk('copy')}>Copy</button><button type="button" disabled={pending || !selectedSongs.length || !targetId} onClick={() => void applyBulk('move')}>Move</button><button type="button" className="danger" disabled={pending || !selectedSongs.length} onClick={() => void applyBulk('remove')}>Remove</button></div></div>}
    {error && <ErrorMessage message={error} />}
    <div className="song-list">{displayedGroups.map(({ primary, variants }, index) => {
      const groupKey = songGroupKey(primary);
      return <PlaylistSong key={primary.id} playlist={playlist} song={primary} groupKey={groupKey} queue={queue} otherVersions={variants.slice(1)} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} removeSong={removeSong} pending={pending} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} selecting={selecting} selected={selectedIds.has(primary.id)} toggleSelected={() => toggleSong(primary.id)} reorderEnabled={reordering} dragSource={draggedGroupKey === groupKey} dragTarget={dragTargetKey === groupKey && draggedGroupKey !== groupKey} dragTargetAfter={dragTargetAfter} onDragStart={() => { setDraggedGroupKey(groupKey); setDragTargetKey(undefined); setDragTargetAfter(false); }} onDragEnd={() => { setDraggedGroupKey(undefined); setDragTargetKey(undefined); }} onDragOver={(after) => { setDragTargetKey(groupKey); setDragTargetAfter(after); moveDraggedGroup(groupKey, after); }} index={index} count={displayedGroups.length} moveGroup={moveGroup} />;
    })}</div>
    {!songs.length && <div className="empty">This playlist is ready for songs.</div>}{songs.length > 0 && groups.length === 0 && <div className="empty playlist-filter-empty">No songs match the current search or filters.</div>}
  </div>;
}

function PlaylistSong({ playlist, song, groupKey, queue, otherVersions, openSong, openArtist, addToQueue, removeSong, pending, playlists, refreshLibrary, onError, selecting, selected, toggleSelected, reorderEnabled, dragSource, dragTarget, dragTargetAfter, onDragStart, onDragEnd, onDragOver, index, count, moveGroup }: { playlist: Playlist; song: Song; groupKey: string; queue: Song[]; otherVersions: Song[]; openSong: (song: Song, fallback?: Song[], source?: string) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; removeSong: (playlistId: string, song: Song) => void; pending: boolean; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void; selecting: boolean; selected: boolean; toggleSelected: () => void; reorderEnabled: boolean; dragSource: boolean; dragTarget: boolean; dragTargetAfter: boolean; onDragStart: () => void; onDragEnd: () => void; onDragOver: (after: boolean) => void; index: number; count: number; moveGroup: (from: number, to: number) => void }) {
  return <SwipeableSongRow
    className={`library-song${selecting ? ' selecting' : ''}${reorderEnabled ? ' reordering' : ''}${dragSource ? ' drag-source' : ''}${dragTarget ? ` drag-target insert-${dragTargetAfter ? 'after' : 'before'}` : ''}`}
    onSwipeQueue={() => addToQueue(song)}
    disabled={selecting || reorderEnabled}
    draggable={reorderEnabled && !pending}
    onDragStart={event => { event.dataTransfer.setData('text/plain', groupKey); onDragStart(); }}
    onDragEnd={onDragEnd}
    onDragOver={event => {
      if (!reorderEnabled || pending) return;
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      onDragOver(event.clientY > bounds.top + bounds.height / 2);
    }}
  >
    {reorderEnabled && <div className="playlist-reorder" aria-label={`Reorder ${song.title}`}><span aria-hidden="true" title="Drag to reorder">⠿</span><button type="button" disabled={pending || index === 0} onClick={() => moveGroup(index, index - 1)} aria-label={`Move ${song.title} up`}>↑</button><button type="button" disabled={pending || index === count - 1} onClick={() => moveGroup(index, index + 1)} aria-label={`Move ${song.title} down`}>↓</button></div>}
    {selecting && <input className="bulk-song-select" type="checkbox" checked={selected} onChange={toggleSelected} aria-label={`Select ${song.title}`}/>}
    <SongCard song={song} openSong={() => selecting ? toggleSelected() : openSong(song, queue, playlist.name)} openArtist={openArtist}/>
    {!selecting && !reorderEnabled && <SongActionsMenu song={song} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue} otherVersions={otherVersions} openVersion={openSong} className="playlist-song-menu">{close => playlist.can_edit === false ? null : <button type="button" className="danger song-action-remove" disabled={pending} onClick={() => { close(); removeSong(playlist.id, song); }}>Remove from playlist</button>}</SongActionsMenu>}
  </SwipeableSongRow>;
}

function PlaylistSharingDialog({ playlist, close, save, openShared }: { playlist: Playlist; close: () => void; save: (settings: { visibility: 'private' | 'link' | 'public'; edit_permission: 'owner' | 'whitelist' | 'link' | 'anyone'; editor_ids?: string[] }) => Promise<Playlist>; openShared: (shareId: string) => void }) {
  const [visibility, setVisibility] = useState<NonNullable<Playlist['visibility']>>(playlist.visibility ?? 'private');
  const [permission, setPermission] = useState<NonNullable<Playlist['edit_permission']>>(playlist.edit_permission ?? 'owner');
  const [editorIds, setEditorIds] = useState((playlist.editor_ids ?? []).join(', '));
  const [shareId, setShareId] = useState(playlist.share_id ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const shareUrl = shareId ? `${location.origin}${location.pathname}#shared=${encodeURIComponent(shareId)}` : '';
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setPending(true); setError(undefined);
    try { const updated = await save({ visibility, edit_permission: permission, editor_ids: editorIds.split(',').map(value => value.trim()).filter(Boolean) }); setShareId(updated.share_id ?? shareId); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Sharing settings could not be saved.'); }
    finally { setPending(false); }
  };
  return <DialogBackdrop className="dialog-backdrop" close={close}><form className="playlist-dialog playlist-sharing-dialog" role="dialog" aria-modal="true" aria-labelledby="sharing-dialog-title" onMouseDown={event => event.stopPropagation()} onSubmit={event => void submit(event)}><h2 id="sharing-dialog-title">Share playlist</h2><label htmlFor="playlist-visibility">Who can open this link?</label><select id="playlist-visibility" value={visibility} onChange={event => setVisibility(event.target.value as typeof visibility)}><option value="private">Private</option><option value="link">Anyone with the link</option><option value="public">Any signed-in account</option></select><label htmlFor="playlist-edit-permission">Who can edit?</label><select id="playlist-edit-permission" value={permission} onChange={event => setPermission(event.target.value as typeof permission)}><option value="owner">Owner only</option><option value="whitelist">Selected accounts</option><option value="link">Anyone with the link</option><option value="anyone">Anyone who can open it</option></select>{permission === 'whitelist' && <><label htmlFor="playlist-editors">Editor account IDs (comma separated)</label><textarea id="playlist-editors" value={editorIds} onChange={event => setEditorIds(event.target.value)} /></>}<div><button className="pill" disabled={pending}>{pending ? 'Saving…' : 'Save settings'}</button></div>{error && <ErrorMessage message={error} />}{shareUrl && visibility !== 'private' && <><label htmlFor="playlist-share-url">Share URL</label><input id="playlist-share-url" readOnly value={shareUrl} onFocus={event => event.currentTarget.select()} /><div><button type="button" onClick={() => { void navigator.clipboard?.writeText(shareUrl).then(() => setCopied(true)).catch(() => setError('Copy failed. Select and copy the URL above.')); }}>{copied ? 'Copied' : 'Copy URL'}</button><button type="button" onClick={() => { close(); openShared(shareId); }}>Open shared view</button></div></>}<div><button type="button" onClick={close}>Done</button></div></form></DialogBackdrop>;
}

function PlaylistMetadataDialog({ dialog, close, submit, pending }: { dialog: { mode: 'create' } | { mode: 'edit'; playlist: Playlist }; close: () => void; submit: (name: string, description: string) => void; pending: boolean }) {
  const [name, setName] = useState(dialog.mode === 'edit' ? dialog.playlist.name : '');
  const [description, setDescription] = useState(dialog.mode === 'edit' ? dialog.playlist.description ?? '' : '');
  const onSubmit = (event: FormEvent) => { event.preventDefault(); if (name.trim()) submit(name.trim(), description.trim()); };
  return <DialogBackdrop className="dialog-backdrop" close={close}><form className="playlist-dialog" role="dialog" aria-modal="true" aria-labelledby="playlist-dialog-title" onMouseDown={(event) => event.stopPropagation()} onSubmit={onSubmit}><h2 id="playlist-dialog-title">{dialog.mode === 'create' ? 'New playlist' : 'Edit playlist'}</h2><label htmlFor="playlist-name">Name</label><input id="playlist-name" autoFocus value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /><label htmlFor="playlist-description">Description <span>(optional)</span></label><textarea id="playlist-description" value={description} maxLength={500} onChange={(event) => setDescription(event.target.value)} /><div><button type="button" onClick={close}>Cancel</button><button className="pill" disabled={pending || !name.trim()}>{pending ? 'Saving...' : 'Save'}</button></div></form></DialogBackdrop>;
}
