import { useMemo, useState } from 'react';
import { api } from './api';
import { likedSongIds, likedSourcesForSong } from './likedSongs';
import { transposeChord } from './music';
import type { ChordShape, Line, Playlist, Song, SongVersion } from './types';
import './reader.css';

type Library = { playlists: Playlist[]; items: { playlist_id: string; song_id: string }[] };
type Props = { song: Song; library: Library; onBack: () => void; onSong: (song: Song) => void; onRefresh: () => void; onError: (message: string) => void };

export function safeUltimateGuitarUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'ultimate-guitar.com' || url.hostname.endsWith('.ultimate-guitar.com')) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function embeddedShapeForChord(shapes: Record<string, ChordShape[]> | undefined, chord: string, steps: number): ChordShape | undefined {
  return shapes?.[transposeChord(chord, steps)]?.[0];
}

export function ReaderScreen({ song, library, onBack, onSong, onRefresh, onError }: Props) {
  const [steps, setSteps] = useState(0), [picker, setPicker] = useState(false), [shape, setShape] = useState<{name:string; data?:ChordShape} | null>(null);
  const liked = likedSongIds(library.playlists, library.items).has(song.id);
  const versions = song.other_versions ?? song.versions ?? [];
  const sourceUrl = safeUltimateGuitarUrl(song.source_url);
  const changeLike = async () => { try { if (!library.playlists.some(p => p.id === 'liked')) await api.createPlaylist('Liked Songs', 'liked'); if (liked) { for (const sourceId of likedSourcesForSong(library.playlists, library.items, song.id)) await api.removeSong(sourceId, song.id); } else await api.addSong('liked', song.id); onRefresh(); } catch (error) { onError(error instanceof Error ? error.message : 'Could not update liked songs.'); } };
  const add = async (id: string) => { try { await api.addSong(id, song.id); setPicker(false); onRefresh(); } catch (error) { onError(error instanceof Error ? error.message : 'Could not add this song.'); } };
  const chooseShape = async (name: string, embedded?: ChordShape) => { if (embedded) { setShape({name, data:embedded}); return; } try { const catalog = await api.shapes(name, song.tuning, song.source_url); setShape({name, data: catalog[0] as ChordShape | undefined}); } catch { setShape({name}); } };
  return <>
    <div className="reader-top"><button onClick={onBack} aria-label="Back">‹</button><span><strong>{song.title}</strong><small>{song.artist}</small></span><button className={liked ? 'liked' : ''} onClick={changeLike} aria-label={liked ? 'Unlike song' : 'Like song'}>♥</button><button onClick={() => setPicker(!picker)} aria-label="Add to playlist">+</button></div>
    {picker && <div className="add-menu">{library.playlists.filter(p => p.id !== 'liked').map(p => <button key={p.id} onClick={() => add(p.id)}>Add to {p.name}</button>)}{library.playlists.length <= 1 && <span>Create a playlist in Library first.</span>}</div>}
    <div className="song-meta">{song.tonality && <span>Key {transposeChord(song.tonality, steps)}</span>}{song.capo != null && <span>Capo {song.capo}</span>}{song.tuning && <span>{song.tuning}</span>}<span>♬ {song.votes ?? 0}</span>{sourceUrl && <a className="source-link" href={sourceUrl} target="_blank" rel="noopener noreferrer">Ultimate Guitar ↗</a>}</div>
    <div className="transpose"><span>Transpose</span><button aria-label="Transpose down" onClick={() => setSteps(x => Math.max(-11, x - 1))}>−</button><b>{steps > 0 ? `+${steps}` : steps}</b><button aria-label="Transpose up" onClick={() => setSteps(x => Math.min(11, x + 1))}>+</button><button className="transpose-reset" onClick={() => setSteps(0)} disabled={steps === 0}>Reset</button></div>
    {versions.length > 0 && <details className="versions"><summary>Versions ({versions.length})</summary>{versions.map(version => <button key={String(version.id)} onClick={() => onSong({ id:String(version.id), title:version.song_name || song.title, artist:version.artist_name || song.artist, source_url:version.tab_url, type:version.type, tonality:version.tonality_name, votes:version.votes })}>{version.type || 'Chords'} · v{version.version || '—'}</button>)}</details>}
    <div className="sheet">{song.sections?.length ? song.sections.map((section,index) => <section key={`${section.name}-${index}`}><h3>{section.name}</h3>{section.lines.map((line,lineIndex) => <SongLine key={lineIndex} line={line} steps={steps} shapes={song.chord_shapes} choose={chooseShape}/>)}</section>) : <RawFallback raw={song.raw_content}/>}</div>
    {shape && <ShapeModal title={shape.name} shape={shape.data} close={() => setShape(null)}/>} 
  </>;
}

function SongLine({ line, steps, shapes, choose }: { line:Line; steps:number; shapes?:Record<string,ChordShape[]>; choose:(name:string,data?:ChordShape)=>void }) {
  if (line.type === 'empty') return <div className="empty-line"/>;
  if (line.type === 'tab') return <pre className="tab">{(line.lines ?? [line.text ?? '']).join('\n')}</pre>;
  if (line.type === 'lyrics') return <pre>{line.text}</pre>;
  let end = -1;
  return <div className="chords">{line.chords?.map((chord, index) => { const name = transposeChord(chord.chord, steps), left = Math.max(chord.position, end + 1); end = left + name.length; return <button key={index} style={{left:`${left}ch`}} onClick={() => choose(name, embeddedShapeForChord(shapes, chord.chord, steps))}>{name}</button>; })}</div>;
}

function RawFallback({ raw }: { raw?: string }) { return <pre className="raw-content">{raw || 'This song has not been hydrated yet. Choose another version or try again later.'}</pre>; }

function ShapeModal({ title, shape, close }: { title:string; shape?:ChordShape; close:()=>void }) {
  const frets = shape?.frets ?? [];
  return <div className="modal-backdrop" onClick={close}><div className="modal" role="dialog" aria-modal="true" aria-label={`${title} chord shape`} onClick={event => event.stopPropagation()}><button className="close" onClick={close}>×</button><p>CHORD</p><h2>{title}</h2>{shape ? <div className="diagram" aria-label={`Fret diagram for ${title}`}>{[0,1,2,3,4,5].map((fret, row) => <div className="diagram-row" key={row}>{frets.slice().reverse().map((value, string) => <i key={string} className={value === fret && fret > 0 ? 'pressed' : ''}>{row === 0 ? (value === 0 ? '○' : value < 0 ? '×' : '') : ''}</i>)}</div>)}</div> : <small>No fingering was supplied for this chord.</small>}</div></div>;
}
