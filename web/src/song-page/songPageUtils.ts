/** Song page transformations, parsing, and display helpers. */
import { notesInKey, transposeChord } from "../music";
import type { ChordShape, Instrument, Line, Song } from "../types";

export function safeUltimateGuitarUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === "ultimate-guitar.com" || url.hostname.endsWith(".ultimate-guitar.com"))
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

export function safeSourceLink(value?: string): { url: string; label: string } | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return undefined;
    if (url.hostname === "www.tab4u.com") return { url: url.href, label: "Tab4U" };
    if (url.hostname === "ultimate-guitar.com" || url.hostname.endsWith(".ultimate-guitar.com"))
      return { url: url.href, label: "Ultimate Guitar" };
  } catch {
    return undefined;
  }
}

/** Uses provider metadata to select the instrument-specific tuning and shape catalog. */
export function instrumentForSong(song: Pick<Song, "type" | "source_url">): Instrument {
  const metadata = `${song.type ?? ""} ${song.source_url ?? ""}`.toLocaleLowerCase();
  if (metadata.includes("ukulele")) return "ukulele";
  if (metadata.includes("bass")) return "bass";
  return "guitar";
}

export function embeddedShapesForChord(
  shapes: Record<string, ChordShape[]> | undefined,
  chord: string,
  steps: number,
): ChordShape[] {
  return shapes?.[transposeChord(chord, steps)] ?? [];
}

/** Keeps the song's fingering first while adding distinct catalog positions. */
export function mergeChordShapes(embedded: ChordShape[], catalog: ChordShape[]): ChordShape[] {
  const seen = new Set<string>();
  return [...embedded, ...catalog].filter((shape) => {
    if (!shape.frets?.length) return false;
    const key = `${shape.fret ?? shape.base_fret ?? 0}:${shape.frets.join(",")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Keeps the song's original chord shapes and calculates the capo for its transposed key. */
export function capoSuggestion(
  shapeKey: string,
  transposeSteps: number,
  originalCapo = 0,
): { capo: number; capoShift: number; shapeKey: string } | undefined {
  if (
    !notesInKey(shapeKey).length ||
    !Number.isInteger(originalCapo) ||
    originalCapo < 0 ||
    originalCapo > 7
  )
    return undefined;
  const capo = originalCapo + transposeSteps;
  if (capo < 0 || capo > 7) return undefined;
  return { capo, capoShift: transposeSteps, shapeKey };
}

/** Maps sounding-key transposition to the chord names used with a capo. */
export function capoChordSteps(
  transposeSteps: number,
  capo: number,
  useCapoShapes: boolean,
): number {
  return useCapoShapes ? transposeSteps - capo : transposeSteps;
}

export function songDirection(song: Song): "rtl" | "ltr" {
  const text = [
    song.title,
    song.artist,
    ...(song.sections ?? []).flatMap((section) =>
      section.lines.filter((line) => line.type === "lyrics").map((line) => line.text ?? ""),
    ),
  ].join(" ");
  const hebrew = text.match(/[\u0590-\u05ff]/g)?.length ?? 0;
  const latin = text.match(/[a-z]/gi)?.length ?? 0;
  return hebrew > latin ? "rtl" : "ltr";
}

export function editableSongText(song: Song): string {
  if (song.raw_content) return song.raw_content;
  return (song.sections ?? [])
    .flatMap((section) =>
      [
        `[${section.name}]`,
        ...section.lines.map((line) => {
          if (line.type === "chords" && line.chords?.length) {
            const chars = [
              ..." ".repeat(
                Math.max(0, ...line.chords.map((chord) => chord.position + chord.chord.length)),
              ),
            ];
            for (const chord of line.chords)
              for (let index = 0; index < chord.chord.length; index += 1)
                chars[chord.position + index] = chord.chord[index];
            return chars.join("");
          }
          return line.text ?? (line.type === "empty" ? "" : (line.lines ?? []).join("\n"));
        }),
      ].join("\n"),
    )
    .join("\n");
}

const personalChordPattern =
  /^[A-G](?:#|b)?(?:maj|min|dim|aug|sus|add|m)?\d*(?:sus\d+|add\d+)?(?:\/[A-G](?:#|b)?)?$/;

/** Parses the editor's chord-above-lyric text into reader lines with stable chord positions. */
export function sectionsFromPersonalText(value: string): NonNullable<Song["sections"]> {
  const sections: NonNullable<Song["sections"]> = [];
  let section = { name: "Verse", lines: [] as Line[] };
  const flush = () => {
    if (section.lines.length) sections.push(section);
  };
  for (const text of value.replaceAll("\r", "").split("\n")) {
    const heading = text.match(/^\[(.{1,80})\]$/);
    if (heading) {
      flush();
      section = { name: heading[1], lines: [] };
      continue;
    }
    if (!text.trim()) {
      section.lines.push({ type: "empty" });
      continue;
    }
    const tokens = [...text.matchAll(/\S+/g)];
    if (tokens.length && tokens.every((token) => personalChordPattern.test(token[0]))) {
      section.lines.push({
        type: "chords",
        chords: tokens.map((token) => ({ chord: token[0], position: token.index ?? 0 })),
      });
    } else section.lines.push({ type: "lyrics", text });
  }
  flush();
  if (!sections.length) sections.push(section);
  return sections;
}

export function chordDisplayOffsets(
  chords: { chord: string; position: number }[],
  names: string[],
  rtl: boolean,
  minimumWidth = 0,
): number[] {
  const lineWidth = Math.max(
    minimumWidth,
    ...chords.map((chord, index) => chord.position + names[index].length),
  );
  const raw = chords.map((chord, index) =>
    rtl ? lineWidth - chord.position - names[index].length : chord.position,
  );
  const offsets = raw.slice();
  let end = -1;
  [...raw.keys()]
    .sort((left, right) => raw[left] - raw[right])
    .forEach((index) => {
      offsets[index] = Math.max(raw[index], end + 1);
      end = offsets[index] + names[index].length;
    });
  return offsets;
}

/** Splits a chord-and-lyric line into rows while keeping chord positions relative to each lyric row. */
export function wrapChordedLine(
  chords: { chord: string; position: number }[],
  names: string[],
  lyrics: string,
  columns: number,
  rtl: boolean,
) {
  const width = Math.max(1, columns);
  const count = Math.max(
    lyrics.length,
    ...chords.map((chord, index) => chord.position + names[index].length),
  );
  return Array.from({ length: Math.max(1, Math.ceil(count / width)) }, (_, row) => {
    const start = row * width,
      end = Math.min(count, start + width);
    const local = chords.flatMap((chord, index) =>
      chord.position >= start && chord.position < end
        ? [
            {
              chord: names[index],
              source: chord.chord,
              position: chord.position - start,
              name: names[index],
            },
          ]
        : [],
    );
    const localOffsets = chordDisplayOffsets(
      local,
      local.map((chord) => chord.name),
      rtl,
      end - start,
    );
    return {
      lyrics: lyrics.slice(start, end),
      chords: local.map((chord, index) => ({
        chord: chord.chord,
        source: chord.source,
        position: localOffsets[index],
      })),
    };
  });
}

type DisplayBarre = { fret: number; startString: number; endString: number };
export type ChordShapeDisplay = {
  frets: number[];
  fingers: number[];
  baseFret: number;
  fretCount: number;
  barres: DisplayBarre[];
};

export function chordShapeDisplay(shape: ChordShape, minFretCount = 5): ChordShapeDisplay {
  const sourceFrets = shape.frets ?? [];
  const frets = sourceFrets.slice().reverse();
  const fingers = sourceFrets.map(
    (_, index) => shape.fingers?.[sourceFrets.length - 1 - index] ?? 0,
  );
  const positiveFrets = frets.filter((fret) => fret > 0);
  const requestedBaseFret = shape.fret ?? shape.base_fret ?? 0;
  const baseFret =
    requestedBaseFret > 1
      ? requestedBaseFret
      : positiveFrets.some((fret) => fret > 5)
        ? Math.min(...positiveFrets)
        : 1;
  const displayedFrets = frets.map((fret) =>
    fret > 0 && baseFret > 1 ? fret - baseFret + 1 : fret,
  );
  const fretCount = Math.min(
    10,
    Math.max(minFretCount, ...displayedFrets.filter((fret) => fret > 0), minFretCount),
  );
  const stringCount = frets.length;
  const barres = (shape.list_capos ?? shape.listCapos ?? []).flatMap((capo) => {
    const sourceFret = capo.fret,
      sourceStart = capo.startString ?? capo.start_string,
      sourceEnd = capo.lastString ?? capo.last_string;
    if (sourceFret == null || sourceStart == null || sourceEnd == null) return [];
    const fret = sourceFret > 0 && baseFret > 1 ? sourceFret - baseFret + 1 : sourceFret;
    const startString = stringCount - 1 - Math.max(sourceStart, sourceEnd);
    const endString = stringCount - 1 - Math.min(sourceStart, sourceEnd);
    return fret >= 1 && fret <= fretCount && startString >= 0 && endString < stringCount
      ? [{ fret, startString, endString }]
      : [];
  });
  return { frets: displayedFrets, fingers, baseFret, fretCount, barres };
}

/** Restore a bounded desktop song page layout preference. */
export function readSongPageDimension(
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof localStorage === "undefined") return fallback;
  const value = localStorage.getItem(key);
  if (value === null || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}
