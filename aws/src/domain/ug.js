import { structureTabLines } from "./tab.js";

export const CONTENT_VERSION = 5;

export function decodeHtmlEntities(value) {
  return String(value ?? "")
    .replace(/&quot;|&#34;/g, '"')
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
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)));
}

const sectionHeader = /^\s*\[(?!tab\b|\/tab\b|ch\b|\/ch\b)([^\]]+)\]\s*$/;

function sectionName(line) {
  const match = line.match(sectionHeader);
  return match ? match[1].trim() : null;
}

function parseChordLine(line) {
  const chords = [];
  let visualPosition = 0;
  let lastTagEnd = 0;
  const chordTag = /\[ch\](.*?)\[\/ch\]/g;
  for (const match of line.matchAll(chordTag)) {
    visualPosition += line.slice(lastTagEnd, match.index).length;
    chords.push({ chord: match[1], position: visualPosition });
    visualPosition += match[1].length;
    lastTagEnd = match.index + match[0].length;
  }
  return chords;
}

function classifyLine(line, lines) {
  if (sectionName(line) !== null) return;
  if (line.trim() === "") lines.push({ type: "empty" });
  else if (/\[ch\]/.test(line)) {
    const outside = line.replace(/\[ch\][\s\S]*?\[\/ch\]/g, "");
    if (/[A-Za-z]{2,}|[\u0590-\u05ff]|=/.test(outside)) {
      lines.push({ type: "lyrics", text: line.replace(/\[\/?ch\]/g, "") });
    } else {
      lines.push({ type: "chords", chords: parseChordLine(line) });
    }
  } else lines.push({ type: "lyrics", text: line });
}

function trimEmptyEdges(lines) {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].type === "empty") start += 1;
  while (end > start && lines[end - 1].type === "empty") end -= 1;
  return lines.slice(start, end);
}

export function parseContent(rawContent) {
  const body = String(rawContent ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const sections = [];
  let name = "";
  let lines = [];
  const flush = () => {
    if (name) {
      sections.push({ name, lines });
    } else {
      const trimmed = trimEmptyEdges(lines);
      if (trimmed.length > 0) sections.push({ name: "", lines: trimmed });
    }
    name = "";
    lines = [];
  };
  const regularLines = (text) => {
    for (const line of text.split("\n")) {
      const foundName = sectionName(line);
      if (foundName !== null) {
        flush();
        name = foundName;
      } else classifyLine(line, lines);
    }
  };

  const tabBlock = /\[tab\]([\s\S]*?)\[\/tab\]/g;
  let lastIndex = 0;
  for (const match of body.matchAll(tabBlock)) {
    regularLines(body.slice(lastIndex, match.index));
    const tabLines = match[1].split("\n").map((line) => line.replace(/\r/g, "").trimEnd()).filter(Boolean);
    if (tabLines.length > 0) {
      if (tabLines.some((line) => /\[ch\]/.test(line))) tabLines.forEach((line) => classifyLine(line, lines));
      else lines.push({ type: "tab", lines: tabLines });
    }
    lastIndex = match.index + match[0].length;
  }
  regularLines(body.slice(lastIndex));
  flush();
  const hasNamedSection = sections.some((section, index) => index > 0 && Boolean(section.name.trim()));
  return sections.map((section, index) => ({
    ...section,
    ...(index === 0 && !section.name.trim() && hasNamedSection ? { kind: "info" } : {}),
    lines: structureTabLines(section.lines),
  }));
}

export function parseChordShapes(applicature) {
  const shapes = {};
  for (const [name, variants] of Object.entries(applicature ?? {})) {
    if (!Array.isArray(variants)) continue;
    shapes[name] = variants.map((variant) => ({
      id: variant.id ?? "",
      frets: variant.frets ?? [],
      fingers: variant.fingers ?? [],
      fret: variant.fret ?? 0,
      type: variant.type ?? "",
      note_index: variant.noteIndex ?? null,
      notes: variant.notes ?? [],
      list_capos: variant.listCapos ?? [],
      base_display_note: variant.baseDisplayNote ?? "",
    }));
  }
  return shapes;
}

export function parseStrummings(value) {
  if (!Array.isArray(value)) return [];
  return value.map((strumming) => ({
    part: strumming.part ?? "",
    denominator: strumming.denuminator ?? 16,
    bpm: strumming.bpm ?? 0,
    is_triplet: Boolean(strumming.is_triplet),
    measures: Array.isArray(strumming.measures)
      ? strumming.measures.map((measure) => typeof measure === "object" ? (measure.measure ?? 0) : Number(measure))
      : [],
  }));
}

export function parseVersions(value) {
  if (!Array.isArray(value)) return [];
  return value.map((version) => ({
    id: version.id ?? 0,
    song_name: version.song_name ?? "",
    artist_name: version.artist_name ?? "",
    type: version.type ?? "",
    part: version.part ?? "",
    version: version.version ?? 0,
    votes: version.votes ?? 0,
    rating: version.rating ?? 0,
    difficulty: version.difficulty || null,
    tonality_name: version.tonality_name || null,
    tab_url: version.tab_url ?? "",
    album_cover_url: version.album_cover?.web_album_cover?.small ?? null,
  }));
}

export function parseSongStats(value) {
  if (!value || typeof value !== "object") return null;
  return { view_total: value.view_total ?? 0, favorites_count: value.favorites_count ?? 0 };
}

export function parsePageData({ sourceUrl, pageData, votes = 0 }) {
  let snapshot;
  try {
    snapshot = typeof pageData === "string" ? JSON.parse(pageData) : pageData;
  } catch {
    const error = new Error("page_data must be valid JSON");
    error.statusCode = 400;
    throw error;
  }
  if (!snapshot || typeof snapshot !== "object") throw new Error("page_data must be a JSON object or JSON string");
  const tab = snapshot.tab ?? {};
  const tabView = snapshot.tab_view ?? {};
  const meta = tabView.meta ?? {};
  const rawContent = decodeHtmlEntities(tabView.wiki_tab?.content ?? "");
  const strummings = parseStrummings(tabView.strummings ?? []);
  const tuningValue = meta.tuning?.name ?? meta.tuning?.value ?? tab.tuning;
  return {
    id: tab.id == null ? null : String(tab.id),
    title: tab.song_name ?? "",
    artist: tab.artist_name ?? "",
    tonality: meta.tonality ?? tab.tonality_name ?? null,
    capo: meta.capo ?? tab.capo ?? null,
    tuning: tuningValue && tuningValue !== "Standard" ? tuningValue : null,
    difficulty: meta.difficulty || tab.difficulty || null,
    sections: parseContent(rawContent),
    chord_shapes: parseChordShapes(tabView.applicature ?? snapshot.applicature ?? {}),
    raw_content: rawContent,
    source_url: sourceUrl,
    bpm: strummings.length > 0 ? strummings[0].bpm : null,
    album_cover_url: tab.album_cover?.web_album_cover?.small ?? null,
    artist_cover_url: tab.artist_cover?.web_artist_cover?.small ?? null,
    strummings,
    versions: parseVersions(tabView.versions ?? []),
    stats: parseSongStats(tabView.stats ?? null),
    votes: Number(votes) || 0,
    tab_type: tab.type ?? null,
    source_font: "roboto-mono",
  };
}
