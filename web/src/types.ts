export type Chord = { chord: string; position: number };
export type Line = { type: 'chords' | 'lyrics' | 'tab' | 'empty'; text?: string; chords?: Chord[] };
export type Song = { id: string; title: string; artist: string; tonality?: string; capo?: number; tuning?: string; sections?: { name: string; lines: Line[] }[]; source_url?: string; album_cover_url?: string; votes?: number; type?: string };
export type Playlist = { id: string; name: string; kind: 'user' | 'liked' };
