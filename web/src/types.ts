export type Chord = { chord: string; position: number };
export type Line = { type: 'chords' | 'lyrics' | 'tab' | 'empty'; text?: string; lines?: string[]; chords?: Chord[] };
export type ChordShapeCapo = { fret?: number; startString?: number; lastString?: number; start_string?: number; last_string?: number; finger?: number };
export type ChordShape = { frets?: number[]; fingers?: number[]; fret?: number; base_fret?: number; type?: string; name?: string; list_capos?: ChordShapeCapo[]; listCapos?: ChordShapeCapo[] };
export type SongVersion = { id: string | number; song_name?: string; artist_name?: string; type?: string; version?: number; votes?: number; tab_url?: string; tonality_name?: string };
export type Song = { id: string; title: string; artist: string; tonality?: string; capo?: number; tuning?: string; sections?: { name: string; lines: Line[] }[]; raw_content?: string; chord_shapes?: Record<string, ChordShape[]>; other_versions?: SongVersion[]; versions?: SongVersion[]; source_url?: string; album_cover_url?: string; votes?: number; type?: string; search_source?: 'catalog' | 'ultimate-guitar' | 'tab4u' };
export type Playlist = { id: string; name: string; kind: 'user' | 'liked' };
export type Tab4uResult = { id: string; title: string; artist: string; source_url: string };
