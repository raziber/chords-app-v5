import { MoreIcon, HeartIcon } from './icons';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent, type CSSProperties } from 'react';
import { PlaylistPicker } from './PlaylistPicker';
import { SongCover } from './SongCover';
import type { Playlist, Song } from './types';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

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

export function shouldDismissSheetDrag(distance: number): boolean { return distance >= 80; }

/** Keeps a right-opening desktop menu within the horizontal viewport. */
export function desktopMenuOffset(left: number, width: number, viewportWidth: number): number {
  return Math.min(0, viewportWidth - 12 - left - width);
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
  disableLibraryActions?: boolean;
  disableQueueAction?: boolean;
  /** Optional controls rendered at the top of the menu before standard song actions. */
  topContent?: (close: () => void) => ReactNode;
  children?: (close: () => void) => ReactNode;
};

/** Shared responsive action menu: desktop popover and accessible mobile sheet. */
export function ActionMenu({ label, heading, className = '', children }: { label: string; heading: ReactNode; className?: string; children: (close: () => void) => ReactNode }) {
  const menu = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>();
  const dragStart = useRef<number>();
  const suppressHandleClick = useRef(false);
  const [dragDistance, setDragDistance] = useState(0);
  const [desktopOffset, setDesktopOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [entered, setEntered] = useState(false);
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed');
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 759px)').matches);

  const close = useCallback(() => {
    if (phase !== 'open') return;
    if (mobile && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase('closing');
      closeTimer.current = setTimeout(() => setPhase('closed'), 220);
    } else setPhase('closed');
  }, [mobile, phase]);

  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!mobile || phase !== 'open' || !event.isPrimary || event.button !== 0) return;
    dragStart.current = event.clientY;
    suppressHandleClick.current = false;
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragStart.current === undefined) return;
    const distance = Math.max(0, event.clientY - dragStart.current);
    if (Math.abs(event.clientY - dragStart.current) > 5) suppressHandleClick.current = true;
    setDragDistance(distance);
  };
  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
    if (dragStart.current === undefined) return;
    const distance = Math.max(0, event.clientY - dragStart.current);
    dragStart.current = undefined;
    setDragging(false);
    if (!cancelled && shouldDismissSheetDrag(distance)) close();
    else setDragDistance(0);
  };

  useEffect(() => { if (phase === 'closed') { setDragDistance(0); setDragging(false); setEntered(false); } }, [phase]);
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 759px)');
    const update = () => setMobile(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useBrowserLayoutEffect(() => {
    if (phase === 'closed' || mobile) return;
    const update = () => {
      if (!menu.current || !panel.current) return;
      setDesktopOffset(desktopMenuOffset(menu.current.getBoundingClientRect().left, panel.current.offsetWidth, window.innerWidth));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [phase, mobile]);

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
      menu.current?.querySelector<HTMLElement>('.song-actions-trigger')?.focus({ preventScroll: true });
    };
  }, [phase === 'closed', mobile]);

  return <div ref={menu} className={`song-versions-menu${phase !== 'closed' ? ' is-open' : ''}${className ? ` ${className}` : ''}${phase === 'closing' ? ' is-closing' : ''}${dragging ? ' is-dragging' : ''}${entered ? ' is-entered' : ''}`} style={{ '--sheet-drag': `${dragDistance}px`, '--desktop-menu-offset': `${desktopOffset}px` } as CSSProperties}>
    <button type="button" className="song-actions-trigger" aria-label={label} aria-haspopup="dialog" aria-expanded={phase === 'open'} onClick={() => { if (phase === 'closed') setPhase('open'); else close(); }}><MoreIcon /></button>
    {phase !== 'closed' && <><div className="song-actions-backdrop" aria-hidden="true" onClick={close} />
    <div ref={panel} onAnimationEnd={event => { if (event.animationName === 'song-actions-slide-in') setEntered(true); }} className="song-actions-panel" role={mobile ? "dialog" : undefined} aria-modal={mobile ? true : undefined} aria-label={mobile ? label : undefined} tabIndex={mobile ? -1 : undefined}>
      <div className="song-actions-handle"><button type="button" aria-label="Close actions" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={event => endDrag(event)} onPointerCancel={event => endDrag(event, true)} onClick={event => { if (event.detail === 0 || !suppressHandleClick.current) close(); }}/></div>
      <div className="song-actions-heading">{heading}</div>
      {children(close)}
    </div></>}
  </div>;
}

/** Provides song actions using the shared responsive menu. */
export function SongActionsMenu({ song, playlists, refreshLibrary, onError, addToQueue, otherVersions = [], openVersion, className = '', liked, onToggleLike, onViewArtist, disableLibraryActions = false, disableQueueAction = false, topContent, children }: Props) {
  return <ActionMenu label={`Actions for ${song.title}`} className={className} heading={<><SongCover id={song.id} title={song.title} artist={song.artist} album={song.album} url={song.album_cover_url}/><div><strong>{song.title}</strong><small>{song.artist}</small></div></>}>
    {close => <>
      {topContent?.(close)}
      {!disableLibraryActions && onToggleLike && <button type="button" className="song-action-like" onClick={() => { close(); onToggleLike(); }}><HeartIcon filled={liked} />{liked ? 'Remove from liked songs' : 'Add to liked songs'}</button>}
      {!disableLibraryActions && <PlaylistPicker song={song} playlists={playlists} onRefresh={refreshLibrary} onError={onError} onSelection={close} inline trigger="Add to playlist" />}
      {!disableQueueAction && <button type="button" className="song-action-queue" onClick={() => { close(); addToQueue(song); }}>Add song to queue</button>}
      {onViewArtist && <button type="button" className="song-action-artist" onClick={() => { close(); onViewArtist(); }}>View artist</button>}
      {otherVersions.length > 0 && <><strong>Other versions</strong>{otherVersions.map(version => <button type="button" className="song-action-version" key={`${version.search_source}-${version.id}`} onClick={() => { close(); openVersion?.(version); }}><span>{version.type || 'Chords'}{version.tonality ? ` · ${version.tonality}` : ''}</span><small>{version.votes ?? 0} votes</small></button>)}</>}
      {children?.(close)}
    </>}
  </ActionMenu>;
}
