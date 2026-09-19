import { useEffect, useMemo, useReducer, useRef, useState, type FormEvent } from 'react';
import { api } from './api';
import type { SongFont } from './hebrewFont';
import { likedSongIds, likedSourcesForSong } from './likedSongs';
import { Metronome } from './Metronome';
import { notesInKey, transposeChord, tuningNotes } from './music';
import { closedPlaylistPicker, createPlaylistWithSong, reducePlaylistPicker } from './playlistPicker';
import type { ChordShape, Line, Playlist, Song, SongVersion } from './types';
import type { SongQueue } from './songQueue';
import './reader.css';
import './hebrew-font.css';
import './playlist-picker.css';

type Library = { playlists: Playlist[]; items: { playlist_id: string; song_id: string }[] };
type Props = { song: Song; library: Library; songFont: SongFont; queue: SongQueue; onBack: () => void; onSong: (song: Song) => void; onQueueMove: (index: number) => void; onQueueRemove: (index: number) => void; onQueueReorder: (from: number, to: number) => void; onQueueClear: () => void; onRefresh: () => void; onError: (message: string) => void };

export function safeUltimateGuitarUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'ultimate-guitar.com' || url.hostname.endsWith('.ultimate-guitar.com')) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function safeSourceLink(value?: string): { url: string; label: string } | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return undefined;
    if (url.hostname === 'www.tab4u.com') return { url: url.href, label: 'Tab4U' };
    if (url.hostname === 'ultimate-guitar.com' || url.hostname.endsWith('.ultimate-guitar.com')) return { url: url.href, label: 'Ultimate Guitar' };
  } catch { return undefined; }
}

export function embeddedShapesForChord(shapes: Record<string, ChordShape[]> | undefined, chord: string, steps: number): ChordShape[] {
  return shapes?.[transposeChord(chord, steps)] ?? [];
}

export function songDirection(song: Song): 'rtl' | 'ltr' {
  const text = [song.title, song.artist, ...(song.sections ?? []).flatMap(section => section.lines.filter(line => line.type === 'lyrics').map(line => line.text ?? ''))].join(' ');
  const hebrew = text.match(/[\u0590-\u05ff]/g)?.length ?? 0;
  const latin = text.match(/[a-z]/gi)?.length ?? 0;
  return hebrew > latin ? 'rtl' : 'ltr';
}

export function chordDisplayOffsets(chords: { chord: string; position: number }[], names: string[], rtl: boolean): number[] {
  const lineWidth = Math.max(0, ...chords.map((chord, index) => chord.position + names[index].length));
  const raw = chords.map((chord, index) => rtl ? lineWidth - chord.position - names[index].length : chord.position);
  const offsets = raw.slice();
  let end = -1;
  [...raw.keys()].sort((left, right) => raw[left] - raw[right]).forEach(index => {
    offsets[index] = Math.max(raw[index], end + 1);
    end = offsets[index] + names[index].length;
  });
  return offsets;
}

type DisplayBarre = { fret: number; startString: number; endString: number };
export type ChordShapeDisplay = { frets: number[]; fingers: number[]; baseFret: number; fretCount: number; barres: DisplayBarre[] };

export function chordShapeDisplay(shape: ChordShape, minFretCount = 5): ChordShapeDisplay {
  const sourceFrets = shape.frets ?? [];
  const frets = sourceFrets.slice().reverse();
  const fingers = sourceFrets.map((_, index) => shape.fingers?.[sourceFrets.length - 1 - index] ?? 0);
  const positiveFrets = frets.filter(fret => fret > 0);
  const requestedBaseFret = shape.fret ?? shape.base_fret ?? 0;
  const baseFret = requestedBaseFret > 1 ? requestedBaseFret : positiveFrets.some(fret => fret > 5) ? Math.min(...positiveFrets) : 1;
  const displayedFrets = frets.map(fret => fret > 0 && baseFret > 1 ? fret - baseFret + 1 : fret);
  const fretCount = Math.min(10, Math.max(minFretCount, ...displayedFrets.filter(fret => fret > 0), minFretCount));
  const stringCount = frets.length;
  const barres = (shape.list_capos ?? shape.listCapos ?? []).flatMap(capo => {
    const sourceFret = capo.fret, sourceStart = capo.startString ?? capo.start_string, sourceEnd = capo.lastString ?? capo.last_string;
    if (sourceFret == null || sourceStart == null || sourceEnd == null) return [];
    const fret = sourceFret > 0 && baseFret > 1 ? sourceFret - baseFret + 1 : sourceFret;
    const startString = stringCount - 1 - Math.max(sourceStart, sourceEnd);
    const endString = stringCount - 1 - Math.min(sourceStart, sourceEnd);
    return fret >= 1 && fret <= fretCount && startString >= 0 && endString < stringCount ? [{ fret, startString, endString }] : [];
  });
  return { frets: displayedFrets, fingers, baseFret, fretCount, barres };
}

export function ReaderScreen({ song, library, songFont, queue, onBack, onSong, onQueueMove, onQueueRemove, onQueueReorder, onQueueClear, onRefresh, onError }: Props) {
  const [steps, setSteps] = useState(0), [queueOpen, setQueueOpen] = useState(false), [showKeyNotes, setShowKeyNotes] = useState(false), [showTuningNotes, setShowTuningNotes] = useState(false), [shape, setShape] = useState<{name:string; data:ChordShape[]; index:number} | null>(null);
  const liked = likedSongIds(library.playlists, library.items).has(song.id);
  const versions = song.other_versions ?? song.versions ?? [];
  const sourceLink = safeSourceLink(song.source_url);
  const direction = songDirection(song);
  const displayedKey = song.tonality ? transposeChord(song.tonality, steps) : undefined;
  const keyNotes = displayedKey ? notesInKey(displayedKey) : [];
  const songTuningNotes = song.tuning ? tuningNotes(song.tuning) : [];
  const changeLike = async () => { try { if (!library.playlists.some(p => p.id === 'liked')) await api.createPlaylist('Liked Songs', 'liked'); if (liked) { for (const sourceId of likedSourcesForSong(library.playlists, library.items, song.id)) await api.removeSong(sourceId, song.id); } else await api.addSong('liked', song.id, song); onRefresh(); } catch (error) { onError(error instanceof Error ? error.message : 'Could not update liked songs.'); } };
  const chooseShape = async (name: string, embedded: ChordShape[]) => { if (embedded.length) { setShape({name, data:embedded, index:0}); return; } try { const catalog = await api.shapes(name, song.tuning, song.source_url); setShape({name, data:catalog as ChordShape[], index:0}); } catch { setShape({name, data:[], index:0}); } };
  return <>
    <div className="reader-top"><button onClick={onBack} aria-label="Back">‹</button><span><strong>{song.title}</strong><small>{song.artist}</small></span><button className={liked ? 'liked' : ''} onClick={changeLike} aria-label={liked ? 'Unlike song' : 'Like song'}>♥</button><PlaylistPicker song={song} playlists={library.playlists} onRefresh={onRefresh} onError={onError}/></div>
    <div className="song-meta">{displayedKey && <button className="key-notes-trigger" aria-expanded={showKeyNotes} onClick={() => setShowKeyNotes(value => !value)}>Key {displayedKey}</button>}{song.capo != null && <span>Capo {song.capo}</span>}{song.tuning && <button className="key-notes-trigger" aria-expanded={showTuningNotes} onClick={() => setShowTuningNotes(value => !value)}>{song.tuning}</button>}<span>♬ {song.votes ?? 0}</span>{sourceLink && <a className="source-link" href={sourceLink.url} target="_blank" rel="noopener noreferrer">{sourceLink.label} ↗</a>}</div>
    {showKeyNotes && keyNotes.length > 0 && <div className="key-notes" aria-label={`Notes in ${displayedKey}`}><small>Notes in {displayedKey}</small><strong>{keyNotes.join('  ·  ')}</strong></div>}
    {showTuningNotes && song.tuning && <div className="key-notes" aria-label={`Notes in ${song.tuning} tuning`}><small>{song.tuning}</small><strong>{songTuningNotes.length > 0 ? songTuningNotes.join('  ·  ') : 'Notes unavailable'}</strong></div>}
    <div className="transpose"><span>Transpose</span><button aria-label="Transpose down" onClick={() => setSteps(x => Math.max(-11, x - 1))}>−</button><b>{steps > 0 ? `+${steps}` : steps}</b><button aria-label="Transpose up" onClick={() => setSteps(x => Math.min(11, x + 1))}>+</button><button className="transpose-reset" onClick={() => setSteps(0)} disabled={steps === 0}>Reset</button></div>
    {queue.songs.length > 0 && <div className="queue-controls"><button type="button" disabled={queue.currentIndex <= 0} onClick={() => onQueueMove(queue.currentIndex - 1)}>‹ Previous</button><button type="button" aria-expanded={queueOpen} onClick={() => setQueueOpen(true)}>Queue · {queue.songs.length}</button><button type="button" disabled={queue.currentIndex >= queue.songs.length - 1 && queue.fallbackSongs.length === 0} onClick={() => onQueueMove(queue.currentIndex + 1)}>Next ›</button></div>}
    {versions.length > 0 && <details className="versions"><summary>Versions ({versions.length})</summary>{versions.map(version => <button key={String(version.id)} onClick={() => onSong({ id:String(version.id), title:version.song_name || song.title, artist:version.artist_name || song.artist, source_url:version.tab_url, type:version.type, tonality:version.tonality_name, votes:version.votes })}>{version.type || 'Chords'} · v{version.version || '—'}</button>)}</details>}
    <Metronome songId={song.id} songBpm={song.bpm}/>
    <div className={`sheet hebrew-font-${songFont} song-font-${songFont}`} dir={direction}>{song.sections?.length ? song.sections.map((section,index) => <section key={`${section.name}-${index}`}><h3>{section.name}</h3>{section.lines.map((line,lineIndex) => <SongLine key={lineIndex} line={line} steps={steps} shapes={song.chord_shapes} choose={chooseShape} rtl={direction === 'rtl'}/>)}</section>) : <RawFallback raw={song.raw_content}/>}</div>
    {shape && <ShapeModal title={shape.name} shapes={shape.data} index={shape.index} select={index => setShape(current => current ? {...current, index} : current)} close={() => setShape(null)}/>}
    {queueOpen && <QueueSheet queue={queue} move={index => { onQueueMove(index); setQueueOpen(false); }} remove={onQueueRemove} reorder={onQueueReorder} clear={() => { onQueueClear(); setQueueOpen(false); }} close={() => setQueueOpen(false)}/>}
  </>;
}

function PlaylistPicker({ song, playlists, onRefresh, onError }: { song: Song; playlists: Playlist[]; onRefresh: () => void; onError: (message: string) => void }) {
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
    try {
      await api.addSong(playlistId, song.id, song);
      onRefresh();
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
      onRefresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not create this playlist.');
    } finally {
      setPending(false);
    }
  };

  return <div className="playlist-picker" ref={container}>
    <button className="playlist-picker-trigger" type="button" aria-label="Add to playlist" aria-haspopup="dialog" aria-expanded={state.open} onClick={() => dispatch('toggle')}>+</button>
    {state.open && <div className="add-menu" role="dialog" aria-label="Add to playlist">
      {state.creating ? <form className="playlist-picker-form" onSubmit={create}>
        <label htmlFor="new-playlist-name">New playlist name</label>
        <input id="new-playlist-name" autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)} />
        <div><button type="button" disabled={pending} onClick={() => dispatch('cancel-create')}>Back</button><button className="playlist-picker-save" disabled={pending || !name.trim()}>{pending ? 'Creating…' : 'Create & add'}</button></div>
      </form> : <>
        {available.map(playlist => <button type="button" key={playlist.id} onClick={() => void add(playlist.id)}>Add to {playlist.name}</button>)}
        {!available.length && <small>No playlists yet.</small>}
        <button type="button" className="playlist-picker-create" onClick={() => dispatch('start-create')}>+ Create new playlist</button>
      </>}
    </div>}
  </div>;
}

export function QueueSheet({ queue, move, remove, reorder, clear, close }: { queue: SongQueue; move: (index: number) => void; remove: (index: number) => void; reorder: (from: number, to: number) => void; clear: () => void; close: () => void }) {
  const visibleSongs = queue.currentIndex >= 0 ? queue.songs.slice(queue.currentIndex) : queue.songs;
  return <div className="modal-backdrop queue-backdrop" onClick={close}><section className="queue-sheet" role="dialog" aria-modal="true" aria-labelledby="queue-title" onClick={event => event.stopPropagation()}><div className="queue-heading"><div><p>UP NEXT</p><h2 id="queue-title">Queue</h2></div><button type="button" aria-label="Close queue" onClick={close}>×</button></div><div className="queue-section-title"><h3>{queue.source || 'Your queue'}</h3>{visibleSongs.length > 0 && <button type="button" onClick={clear}>Clear</button>}</div>{visibleSongs.length === 0 ? <div className="empty">Your queue is empty. Use the three-dot menu on any song to add it here.</div> : <ol className="queue-list">{visibleSongs.map((item, offset) => { const index = queue.currentIndex >= 0 ? queue.currentIndex + offset : offset; const current = index === queue.currentIndex; return <li key={`${item.id}-${item.source_url}-${index}`} className={current ? 'current' : ''}><button type="button" className="queue-song" onClick={() => move(index)}><strong>{item.title}</strong><small>{item.artist}{current ? ' · Now playing' : ''}</small></button><span><button type="button" aria-label={`Move ${item.title} up`} disabled={current || index === 0} onClick={() => reorder(index, index - 1)}>↑</button><button type="button" aria-label={`Move ${item.title} down`} disabled={index === queue.songs.length - 1} onClick={() => reorder(index, index + 1)}>↓</button><button type="button" aria-label={`Remove ${item.title}`} onClick={() => remove(index)}>×</button></span></li>; })}</ol>}</section></div>;
}

function SongLine({ line, steps, shapes, choose, rtl }: { line:Line; steps:number; shapes?:Record<string,ChordShape[]>; choose:(name:string,data:ChordShape[])=>void; rtl:boolean }) {
  if (line.type === 'empty') return <div className="empty-line"/>;
  if (line.type === 'tab') return <pre className="tab">{(line.lines ?? [line.text ?? '']).join('\n')}</pre>;
  if (line.type === 'lyrics') return <pre>{line.text}</pre>;
  const chords = line.chords ?? [];
  const names = chords.map(chord => transposeChord(chord.chord, steps));
  const offsets = chordDisplayOffsets(chords, names, rtl);
  return <div className="chords">{chords.map((chord, index) => { const name = names[index], offset = offsets[index]; return <button key={index} dir="ltr" style={rtl ? {right:`${offset}ch`} : {left:`${offset}ch`}} onClick={() => choose(name, embeddedShapesForChord(shapes, chord.chord, steps))}>{name}</button>; })}</div>;
}

function RawFallback({ raw }: { raw?: string }) { return <pre className="raw-content">{raw || 'This song has not been hydrated yet. Choose another version or try again later.'}</pre>; }

function ShapeModal({ title, shapes, index, select, close }: { title:string; shapes:ChordShape[]; index:number; select:(index:number)=>void; close:()=>void }) {
  const shape = shapes[index], display = shape ? chordShapeDisplay(shape) : undefined;
  return <div className="modal-backdrop" onClick={close}><div className="modal chord-sheet" role="dialog" aria-modal="true" aria-label={`${title} chord shape`} onClick={event => event.stopPropagation()}><button className="close" onClick={close} aria-label="Close">×</button><p>CHORD</p><h2>{title}</h2>{display ? <ChordDiagram title={title} display={display}/> : <small>No fingering was supplied for this chord.</small>}{shapes.length > 1 && <div className="shape-picker"><button onClick={() => select(Math.max(0, index - 1))} disabled={index === 0} aria-label="Previous shape">‹</button><span>{index + 1} / {shapes.length}</span><button onClick={() => select(Math.min(shapes.length - 1, index + 1))} disabled={index === shapes.length - 1} aria-label="Next shape">›</button></div>}</div></div>;
}

function ChordDiagram({ title, display }: { title:string; display:ChordShapeDisplay }) {
  const width = 240, left = 45, right = 195, top = 38, gap = 36, stringGap = display.frets.length > 1 ? (right - left) / (display.frets.length - 1) : 0;
  const height = top + display.fretCount * gap + 18;
  const x = (string: number) => left + string * stringGap;
  const hasBarre = (string: number, fret: number) => display.barres.some(barre => barre.fret === fret && string >= barre.startString && string <= barre.endString);
  return <svg className="diagram" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Fret diagram for ${title}`}>
    {Array.from({length:display.fretCount + 1}, (_, fret) => <line key={`f${fret}`} className={fret === 0 && display.baseFret === 1 ? 'nut' : 'fret'} x1={left} x2={right} y1={top + fret * gap} y2={top + fret * gap}/>) }
    {display.frets.map((_, string) => <line key={`s${string}`} className="string" x1={x(string)} x2={x(string)} y1={top} y2={top + display.fretCount * gap}/>) }
    {display.baseFret > 1 && <text className="base-fret" x={left - 13} y={top + gap * .65}>{display.baseFret}</text>}
    {display.barres.map((barre, i) => <line key={`b${i}`} className="barre" x1={x(barre.startString)} x2={x(barre.endString)} y1={top + (barre.fret - .5) * gap} y2={top + (barre.fret - .5) * gap}/>) }
    {display.frets.map((fret, string) => fret <= 0 ? <text key={`m${string}`} className="marker" x={x(string)} y={22}>{fret === 0 ? 'O' : 'X'}</text> : !hasBarre(string, fret) && <g key={`d${string}`}><circle className="finger-dot" cx={x(string)} cy={top + (fret - .5) * gap} r={10}/>{display.fingers[string] > 0 && <text className="finger-number" x={x(string)} y={top + (fret - .5) * gap + 4}>{display.fingers[string]}</text>}</g>)}
  </svg>;
}
