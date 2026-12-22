/** Song page transformations, parsing, and display helpers. */
import { canonicalChordShapeName, isChordToken, transposeChord } from "../music";
import { formatSectionHeader, isInfoSection, parseSectionHeader, sectionDirection } from "./sectionStyle";
import { prepareReaderLines } from "./tabParse";
import type { ChordShape, Instrument, Line, SectionDirection, Song } from "../types";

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

/**
 * Looks up embedded song shapes by exact chord name first, falling back to
 * canonical shape-name matching so variant spellings (such as `F#m7-5` vs
 * `F#m7b5` or `F#ø7`) resolve to the song's embedded fingering.
 */
export function lookupEmbeddedShapes(
  shapes: Record<string, ChordShape[]> | undefined,
  chord: string,
): ChordShape[] {
  if (!shapes) return [];
  const exact = shapes[chord];
  if (exact?.length) return exact;
  const canonical = canonicalChordShapeName(chord);
  if (canonical !== chord && shapes[canonical]?.length) return shapes[canonical];
  const targetKey = canonical.toLocaleLowerCase("en-US");
  for (const [key, value] of Object.entries(shapes)) {
    if (value?.length && canonicalChordShapeName(key).toLocaleLowerCase("en-US") === targetKey) {
      return value;
    }
  }
  return [];
}

export function embeddedShapesForChord(
  shapes: Record<string, ChordShape[]> | undefined,
  chord: string,
  steps: number,
): ChordShape[] {
  return lookupEmbeddedShapes(shapes, transposeChord(chord, steps));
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

export function songDirection(song: Song): "rtl" | "ltr" {
  const title = song.title?.trim() ?? "";
  const artist = song.artist?.trim() ?? "";
  const normalizedTitle = title.toLowerCase();
  const titleText =
    normalizedTitle === "untitled song" || normalizedTitle === "untitled draft" ? "" : title;
  const artistText = artist.toLowerCase() === "original" ? "" : artist;
  const sections = song.sections ?? [];
  const text = [
    titleText,
    artistText,
    ...sections.flatMap((section) =>
      section.lines.filter((line) => line.type === "lyrics").map((line) => line.text ?? ""),
    ),
  ].join(" ");
  const sectionHebrew =
    sections
      .map((section) => section.name ?? "")
      .join(" ")
      .match(/[\u0590-\u05ff]/g)?.length ?? 0;
  const hebrew = (text.match(/[\u0590-\u05ff]/g)?.length ?? 0) + sectionHebrew;
  const latin = text.match(/[a-z]/gi)?.length ?? 0;
  return hebrew > latin ? "rtl" : "ltr";
}

export function editableSongText(song: Song): string {
  if (song.raw_content) {
    return applySectionDirectionMarkersToRaw(song.raw_content, song.sections ?? []);
  }
  const sections = song.sections ?? [];
  return sections
    .flatMap((section, index) => {
      const renderedLines = section.lines.map((line) => {
        if (line.type === "chords" && line.chords?.length) {
          const chars = [
            ..." ".repeat(
              Math.max(0, ...line.chords.map((chord) => chord.position + chord.chord.length)),
            ),
          ];
          for (const chord of line.chords)
            for (let chordIndex = 0; chordIndex < chord.chord.length; chordIndex += 1)
              chars[chord.position + chordIndex] = chord.chord[chordIndex];
          return chars.join("");
        }
        return line.text ?? (line.type === "empty" ? "" : (line.lines ?? []).join("\n"));
      });
      if (isInfoSection(section, index, sections) || !section.name.trim()) {
        return renderedLines.join("\n");
      }
      return [formatSectionHeader(section.name, sectionDirection(section)), ...renderedLines].join("\n");
    })
    .join("\n");
}

/**
 * Ensures raw editor text reflects explicit section direction flags (`direction`
 * or legacy `ltr: true`) from `sections` by adding ` ->` or ` <-` to matching
 * unmarked section headers, leaving already-marked headers untouched.
 */
export function applySectionDirectionMarkersToRaw(
  raw: string,
  sections: readonly { name: string; direction?: SectionDirection; ltr?: boolean; kind?: string }[],
): string {
  const namedSections = sections.filter(
    (section, index) => !isInfoSection(section, index, sections) && Boolean(section.name.trim()),
  );
  if (!namedSections.some((section) => sectionDirection(section) !== undefined)) return raw;

  let namedIndex = 0;
  let changed = false;
  const lines = raw.split("\n").map((line) => {
    const parsed = parseSectionHeader(line);
    if (!parsed) return line;
    const expected = namedSections[namedIndex];
    namedIndex += 1;
    const expectedDir = expected ? sectionDirection(expected) : undefined;
    if (
      expectedDir &&
      !parsed.direction &&
      expected.name.trim().toLowerCase() === parsed.name.toLowerCase()
    ) {
      changed = true;
      return line.replace(/\[[^\[\]]{1,80}\]/, formatSectionHeader(parsed.name, expectedDir));
    }
    return line;
  });
  return changed ? lines.join("\n") : raw;
}

export const applySectionLtrMarkersToRaw = applySectionDirectionMarkersToRaw;

/** Parses the editor's chord-above-lyric text into reader lines with stable chord positions. */
export function sectionsFromPersonalText(value: string): NonNullable<Song["sections"]> {
  const sections: NonNullable<Song["sections"]> = [];
  let section: { name: string; lines: Line[]; kind?: "info"; direction?: SectionDirection } = {
    name: "Verse",
    lines: [],
  };
  let explicitSection = false;
  const flush = (asInfo = false) => {
    const lines = asInfo
      ? (() => {
          let start = 0;
          let end = section.lines.length;
          while (start < end && section.lines[start].type === "empty") start += 1;
          while (end > start && section.lines[end - 1].type === "empty") end -= 1;
          return section.lines.slice(start, end);
        })()
      : section.lines;
    if (lines.length) {
      sections.push({
        name: asInfo ? "" : section.name,
        ...(asInfo ? { kind: "info" as const } : {}),
        ...(!asInfo && section.direction ? { direction: section.direction } : {}),
        ...(!asInfo && section.direction === "ltr" ? { ltr: true } : {}),
        lines,
      });
    }
  };
  for (const text of value.replaceAll("\r", "").split("\n")) {
    const parsedHeader = parseSectionHeader(text);
    if (parsedHeader && !isChordToken(parsedHeader.name)) {
      flush(!explicitSection);
      section = {
        name: parsedHeader.name,
        ...(parsedHeader.direction ? { direction: parsedHeader.direction } : {}),
        lines: [],
      };
      explicitSection = true;
      continue;
    }
    if (!text.trim()) {
      section.lines.push({ type: "empty" });
      continue;
    }
    const tokens = [...text.matchAll(/\S+/g)];
    if (tokens.length && tokens.every((token) => isChordToken(token[0]))) {
      section.lines.push({
        type: "chords",
        chords: tokens.map((token) => ({ chord: token[0], position: token.index ?? 0 })),
      });
    } else section.lines.push({ type: "lyrics", text });
  }
  flush(false);
  if (!sections.length) sections.push({ name: "Verse", lines: [] });
  return sections.map((entry) => ({ ...entry, lines: prepareReaderLines(entry.lines) }));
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
