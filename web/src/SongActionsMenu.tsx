import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { PlaylistPicker } from './PlaylistPicker';
import { SongCover } from './SongCover';
import type { Playlist, Song } from './types';

type Interaction = { type: 'pointerdown'; inside: boolean } | { type: 'keydown'; key: string };

export function shouldDismissSongActionsMenu(interaction: Interaction): boolean {
  return interaction.type === 'pointerdown' ? !interaction.inside : interaction.key === 'Escape';
}

/** Locks the current page position while a mobile sheet is visible and restores it on dismissal. */
export function lockPageScroll(body: HTMLElement, viewport: Pick<Window, 'scrollY' | 'scrollTo'>): () => void {
  const previous = { position: body.style.position, top: body.style.top, left: body.style.left, right: body.style.right, width: body.style.width, overflow: body.style.overflow };
  const scrollY = viewport.scrollY;
  Object.assign(body.style, { position: 'fixed', top: `-${scrollY}px`, left: '0', right: '0', width: '100%', overflow: 'hidden' });
  return () => { Object.assign(body.style, previous); viewport.scrollTo(0, scrollY); };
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
  const panel = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>();
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed');
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 759px)').matches);

  const close = useCallback(() => {
    if (phase !== 'open') return;
    if (mobile && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase('closing');
      closeTimer.current = setTimeout(() => setPhase('closed'), 220);
    } else setPhase('closed');
  }, [mobile, phase]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 759px)');
    const update = () => setMobile(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (phase === 'closed') return;
    const current = menu.current;
    const sheet = panel.current;
    if (!current || !sheet) return;
    const closeOutside = (event: PointerEvent) => {
      if (shouldDismissSongActionsMenu({ type: 'pointerdown', inside: current.contains(event.target as Node) })) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldDismissSongActionsMenu({ type: 'keydown', key: event.key })) {
        event.preventDefault();
        close();
      } else if (mobile && event.key === 'Tab') {
        const targets = Array.from(sheet.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'));
        const first = targets[0], last = targets[targets.length - 1];
        if (!first) { event.preventDefault(); sheet.focus(); }
        else if (event.shiftKey && (document.activeElement === first || !sheet.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !sheet.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('pointerdown', closeOutside); document.removeEventListener('keydown', onKeyDown); };
  }, [phase, mobile, close]);

  useEffect(() => {
    if (phase === 'closed' || !mobile) return;
    const unlock = lockPageScroll(document.body, window);
    panel.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
    return () => {
      unlock();
      menu.current?.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
    };
  }, [phase === 'closed', mobile]);

  return <details ref={menu} open={phase !== 'closed'} className={`song-versions-menu${className ? ` ${className}` : ''}${phase === 'closing' ? ' is-closing' : ''}`}>
    <summary aria-label={`Actions for ${song.title}`} aria-expanded={phase === 'open'} onClick={event => { event.preventDefault(); if (phase === 'closed') setPhase('open'); else close(); }}>?</summary>
    <div className="song-actions-backdrop" aria-hidden="true" onClick={close} />
    <div ref={panel} className="song-actions-panel" role={mobile ? "dialog" : undefined} aria-modal={mobile ? true : undefined} aria-label={mobile ? `Actions for ${song.title}` : undefined} tabIndex={mobile ? -1 : undefined}>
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
