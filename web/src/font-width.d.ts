declare module '@chords/font-width' {
  export type ParsedFont = { unitsPerEm: number };
  export function parseFont(bytes: Uint8Array | ArrayBuffer): ParsedFont;
  export function measureText(font: ParsedFont | Uint8Array | ArrayBuffer, text: string): number;
  export function characterStops(
    font: ParsedFont | Uint8Array | ArrayBuffer,
    text: string,
  ): { index: number; character: string; start: number; end: number }[];
}
