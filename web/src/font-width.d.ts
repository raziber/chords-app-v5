declare module "@chords/font-width" {
  export type LayoutFont = { unitsPerEm: number };
  export type LyricPoint = { index: number; offset: number };
  export type CharacterStop = { index: number; character: string; start: number; end: number };
  export function parseFont(bytes: Uint8Array | ArrayBuffer): LayoutFont;
  export function measureText(font: LayoutFont, text: string): number;
  export function characterStops(font: LayoutFont, text: string): CharacterStop[];
  export function lyricAnchorX(stops: CharacterStop[], anchor: LyricPoint): number;
  export function chordLyricAnchors(
    font: LayoutFont,
    lyrics: string,
    chords: { chord: string; position: number }[],
    options?: { lyricSize?: number; chordSize?: number },
  ): {
    lyrics: string;
    chords: { chord: string; column: number; start: LyricPoint; center: LyricPoint }[];
  };
}
