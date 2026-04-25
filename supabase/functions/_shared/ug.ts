// Shared UG utilities used by both search-songs and get-song.

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export const UG_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
};

// ─── Data types ─────────────────────────────────────────────────────────────

export interface Section {
  name: string;
  lines: SongLine[];
}

export type SongLine = ChordLine | LyricsLine | TabBlock | EmptyLine;

export interface ChordLine {
  type: "chords";
  chords: ChordPosition[];
}

export interface LyricsLine {
  type: "lyrics";
  text: string;
}

export interface TabBlock {
  type: "tab";
  lines: string[];
}

export interface EmptyLine {
  type: "empty";
}

export interface ChordPosition {
  chord: string;
  position: number; // visual character index (ignoring tag markup)
}

export interface ChordShape {
  id: string;
  frets: number[];
  fingers: number[];
  fret: number; // base fret for barre chords
  type: string;
  note_index: number | null;
  notes: number[]; // MIDI note per string
  list_capos: unknown[];
  base_display_note: string;
}

export interface Strumming {
  part: string;
  denominator: number; // UG source spells it "denuminator" — we correct it
  bpm: number;
  is_triplet: boolean;
  measures: number[]; // raw UG-encoded strum direction values
}

export interface TabVersion {
  id: number;
  song_name: string;
  artist_name: string;
  type: string;
  part: string;
  version: number;
  votes: number;
  rating: number;
  difficulty: string | null;
  tonality_name: string | null;
  tab_url: string;
  album_cover_url: string | null;
}

export interface SongStats {
  view_total: number;
  favorites_count: number;
}

// ─── HTML / JSON extraction ──────────────────────────────────────────────────

export function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&apos;/g, "'")
    .replace(/&rsquo;/g, "’")
    .replace(/&lsquo;/g, "‘")
    .replace(/&rdquo;/g, "”")
    .replace(/&ldquo;/g, "“")
    .replace(/&ndash;/g, "–")
    .replace(/&mdash;/g, "—")
    .replace(/&hellip;/g, "…")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    );
}

export function extractJson(html: string): Record<string, unknown> | null {
  const match = html.match(/data-content="([^"]+)"/);
  if (!match) return null;
  try {
    return JSON.parse(decodeHtmlEntities(match[1])) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// ─── Content parser ──────────────────────────────────────────────────────────

// Matches lines like [Verse 1] or [Chorus] but NOT [tab], [/tab], [ch], [/ch]
const SECTION_HEADER_RE =
  /^\s*\[(?!tab\b|\/tab\b|ch\b|\/ch\b)([^\]]+)\]\s*$/;

function isSectionHeader(line: string): string | null {
  const m = line.match(SECTION_HEADER_RE);
  return m ? m[1].trim() : null;
}

function hasChordTags(line: string): boolean {
  return /\[ch\]/.test(line);
}

function parseChordLine(line: string): ChordPosition[] {
  const chords: ChordPosition[] = [];
  let visualPos = 0;
  let lastTagEnd = 0;
  const re = /\[ch\](.*?)\[\/ch\]/g;
  let m;
  while ((m = re.exec(line)) !== null) {
    // Count visible characters between the end of the last tag and this one
    visualPos += line.slice(lastTagEnd, m.index).length;
    chords.push({ chord: m[1], position: visualPos });
    // Advance by the chord name's visible width
    visualPos += m[1].length;
    lastTagEnd = m.index + m[0].length;
  }
  return chords;
}

function classifyLine(line: string, currentLines: SongLine[]): void {
  const sectionName = isSectionHeader(line);
  if (sectionName !== null) return; // handled by caller
  if (line.trim() === "") {
    currentLines.push({ type: "empty" });
  } else if (hasChordTags(line)) {
    currentLines.push({ type: "chords", chords: parseChordLine(line) });
  } else {
    currentLines.push({ type: "lyrics", text: line });
  }
}

export function parseContent(rawContent: string): Section[] {
  // Normalize line endings so \r never appears in output
  const normalized = rawContent.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // Discard preamble before the first [Intro] section
  const introIdx = normalized.indexOf("[Intro]");
  const body = introIdx >= 0 ? normalized.slice(introIdx) : normalized;

  const sections: Section[] = [];
  let sectionName = "";
  let lines: SongLine[] = [];

  const flush = () => {
    if (sectionName || lines.length > 0) {
      sections.push({ name: sectionName, lines });
      sectionName = "";
      lines = [];
    }
  };

  // Walk through the body, treating [tab]...[/tab] blocks as atomic units
  // so their internal newlines don't get split into individual lines.
  const tabRe = /\[tab\]([\s\S]*?)\[\/tab\]/g;
  let lastIndex = 0;
  let tabMatch;

  while ((tabMatch = tabRe.exec(body)) !== null) {
    // Process regular lines before this tab block
    for (const line of body.slice(lastIndex, tabMatch.index).split("\n")) {
      const sName = isSectionHeader(line);
      if (sName !== null) {
        flush();
        sectionName = sName;
      } else {
        classifyLine(line, lines);
      }
    }

    // Tab block: collect non-empty lines
    const tabLines = tabMatch[1]
      .split("\n")
      .map((l) => l.replace(/\r/g, "").trimEnd())
      .filter((l) => l.length > 0);
    if (tabLines.length > 0) {
      if (tabLines.some((l) => hasChordTags(l))) {
        // Some UG tabs wrap chord-over-lyric pairs inside [tab] blocks.
        // Detect this and process each line normally instead of treating
        // the whole block as raw guitar tab notation.
        for (const line of tabLines) {
          classifyLine(line, lines);
        }
      } else {
        lines.push({ type: "tab", lines: tabLines });
      }
    }

    lastIndex = tabMatch.index + tabMatch[0].length;
  }

  // Remaining text after the last tab block
  for (const line of body.slice(lastIndex).split("\n")) {
    const sName = isSectionHeader(line);
    if (sName !== null) {
      flush();
      sectionName = sName;
    } else {
      classifyLine(line, lines);
    }
  }

  flush();
  return sections;
}

// ─── Chord shapes ────────────────────────────────────────────────────────────

export function parseChordShapes(
  // deno-lint-ignore no-explicit-any
  applicature: Record<string, any>
): Record<string, ChordShape[]> {
  const shapes: Record<string, ChordShape[]> = {};
  for (const [name, variants] of Object.entries(applicature)) {
    if (!Array.isArray(variants)) continue;
    shapes[name] = variants.map((v) => ({
      id: v.id ?? "",
      frets: v.frets ?? [],
      fingers: v.fingers ?? [],
      fret: v.fret ?? 0,
      type: v.type ?? "",
      note_index: v.noteIndex ?? null,
      notes: v.notes ?? [],
      list_capos: v.listCapos ?? [],
      base_display_note: v.baseDisplayNote ?? "",
    }));
  }
  return shapes;
}

export function parseStrummings(
  // deno-lint-ignore no-explicit-any
  raw: any[]
): Strumming[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s) => ({
    part: s.part ?? "",
    denominator: s.denuminator ?? 16, // UG typo: "denuminator"
    bpm: s.bpm ?? 0,
    is_triplet: Boolean(s.is_triplet),
    measures: Array.isArray(s.measures)
      // deno-lint-ignore no-explicit-any
      ? s.measures.map((m: any) =>
        typeof m === "object" ? (m.measure ?? 0) : Number(m)
      )
      : [],
  }));
}

export function parseVersions(
  // deno-lint-ignore no-explicit-any
  raw: any[]
): TabVersion[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((v) => ({
    id: v.id ?? 0,
    song_name: v.song_name ?? "",
    artist_name: v.artist_name ?? "",
    type: v.type ?? "",
    part: v.part ?? "",
    version: v.version ?? 0,
    votes: v.votes ?? 0,
    rating: v.rating ?? 0,
    difficulty: v.difficulty || null,
    tonality_name: v.tonality_name || null,
    tab_url: v.tab_url ?? "",
    album_cover_url: v.album_cover?.web_album_cover?.small ?? null,
  }));
}

export function parseSongStats(
  // deno-lint-ignore no-explicit-any
  raw: any
): SongStats | null {
  if (!raw || typeof raw !== "object") return null;
  return {
    view_total: raw.view_total ?? 0,
    favorites_count: raw.favorites_count ?? 0,
  };
}
