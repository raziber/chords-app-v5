/** Detects ASCII tablature and groups it into structured staves for the reader. */
import type { Chord, Line, TabLyrics, TabStaffData } from "../types";

const STAFF_LINE = /^\s*([A-Ga-g](?:#|b|♯|♭)?)\s*\|{1,2}(.*)$/;
const REPEAT_SUFFIX = /(?:\s+|\|)(\(?\s*(?:x\s*\d+|\d+\s*x|repeat(?:\s+x?\s*\d+)?)\s*\)?)\s*$/i;
const REPEAT_LINE = /^\s*(\(?\s*(?:x\s*\d+|\d+\s*x|repeat(?:\s+x?\s*\d+)?)\s*\)?)\s*$/i;
const TAB_BODY = /^[\s0-9A-Za-z/\\~^*.()[\]{}|:\-–—=]*$/;
const TECHNIQUE = /[/\\~^*]/;
const CHORD_TOKEN =
  /^[A-G](?:#|b)?(?:maj|min|dim|aug|sus|add|m)?\d*(?:sus\d+|add\d+)?(?:\/[A-G](?:#|b)?)?$/;

function normalizeRepeat(value: string): string {
  const text = value.replace(/[()]/g, "").replace(/\s+/g, "").toLowerCase();
  const times = text.match(/x(\d+)/) || text.match(/(\d+)x/) || text.match(/repeatx?(\d+)/);
  if (times) return `x${times[1]}`;
  if (text === "repeat") return "repeat";
  return value.trim();
}

function splitRepeat(line: string): { body: string; repeat: string | null } {
  const match = line.match(REPEAT_SUFFIX);
  if (!match || match.index == null) return { body: line, repeat: null };
  return { body: line.slice(0, match.index).trimEnd(), repeat: normalizeRepeat(match[1]) };
}

export function isTabStaffLine(line: string): boolean {
  const { body } = splitRepeat(line);
  const match = body.match(STAFF_LINE);
  if (!match) return false;
  const staff = match[2] ?? "";
  if (staff.length < 3 || !TAB_BODY.test(staff)) return false;
  return /[-–—0-9]/.test(staff);
}

export function isRepeatLine(line: string): boolean {
  return REPEAT_LINE.test(line.trim());
}

function prefixLength(line: string): number {
  const { body } = splitRepeat(line);
  const match = body.match(STAFF_LINE);
  if (!match) return 0;
  return body.length - (match[2] ?? "").length;
}

function tokenizeBody(body: string) {
  const marks: { column: number; text: string }[] = [];
  const bars: number[] = [];
  let index = 0;
  while (index < body.length) {
    const char = body[index];
    if (char === "|" || char === ":") {
      if (char === "|") bars.push(index);
      index += 1;
      continue;
    }
    if (/\d/.test(char)) {
      let end = index + 1;
      while (end < body.length && /\d/.test(body[end])) end += 1;
      marks.push({ column: index, text: body.slice(index, end) });
      index = end;
      continue;
    }
    if (char === "(") {
      const close = body.indexOf(")", index + 1);
      if (close > index) {
        marks.push({ column: index, text: body.slice(index, close + 1) });
        index = close + 1;
        continue;
      }
    }
    if (/[A-Za-z]/.test(char)) {
      let end = index + 1;
      while (end < body.length && /[A-Za-z]/.test(body[end])) end += 1;
      marks.push({ column: index, text: body.slice(index, end) });
      index = end;
      continue;
    }
    if (TECHNIQUE.test(char) || char === "." || char === "*") {
      marks.push({ column: index, text: char });
      index += 1;
      continue;
    }
    index += 1;
  }
  return { marks, bars, columns: body.length };
}

function sameLabel(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function staffSizeOf(labels: string[]): number {
  for (let size = 4; size <= 8; size += 1) {
    if (labels.length < size || labels.length % size !== 0) continue;
    if (labels.length === size) return size;
    const stacked = labels.every((label, index) => index % size !== 0 || sameLabel(label, labels[0]));
    if (stacked) return size;
  }
  if (labels.length >= 4 && labels.length <= 8) return labels.length;
  if (labels.length % 6 === 0) return 6;
  if (labels.length % 4 === 0) return 4;
  return Math.min(8, Math.max(4, labels.length));
}

function parseStaffLines(rawLines: string[]): TabStaffData & { repeat: string | null } {
  const parsed = rawLines.map((line) => {
    const { body, repeat } = splitRepeat(line);
    const match = body.match(STAFF_LINE);
    const label = match?.[1] ?? "";
    const staffBody = match?.[2] ?? "";
    return { label, repeat, prefix: prefixLength(line), ...tokenizeBody(staffBody) };
  });
  return {
    labels: parsed.map((line) => line.label),
    columns: Math.max(0, ...parsed.map((line) => line.columns)),
    prefix: Math.max(0, ...parsed.map((line) => line.prefix)),
    strings: parsed.map((line) => ({ label: line.label, marks: line.marks })),
    bars: [...new Set(parsed.flatMap((line) => line.bars))].sort((left, right) => left - right),
    repeat: parsed.map((line) => line.repeat).find(Boolean) ?? null,
  };
}

export function parseTabBlock(rawLines: string[]): { lines: string[]; staff: TabStaffData & { repeat: string | null } }[] {
  const lines = rawLines.map((line) => line.replace(/\r/g, "").trimEnd()).filter((line) => isTabStaffLine(line));
  if (lines.length < 4) return [];
  const labels = lines.map((line) => line.match(STAFF_LINE)?.[1] ?? "");
  const size = staffSizeOf(labels);
  if (size < 4) return [];
  const staves = [];
  for (let index = 0; index < lines.length; index += size) {
    const chunk = lines.slice(index, index + size);
    if (chunk.length < 4) break;
    staves.push({ lines: chunk, staff: parseStaffLines(chunk) });
  }
  return staves;
}

function lyricTokens(text: string, prefix: number) {
  return [...text.matchAll(/\S+/g)].map((token) => ({
    text: token[0],
    column: Math.max(0, (token.index ?? 0) - prefix),
  }));
}

function looksSynced(text: string, columns: number): boolean {
  if (!text.trim()) return false;
  if (/\S {2,}\S/.test(text)) return true;
  return text.length >= Math.min(columns, 12) && /\s{2,}/.test(text);
}

function chordLineFromText(text: string): Chord[] | null {
  const tokens = [...text.matchAll(/\S+/g)];
  if (!tokens.length || !tokens.every((token) => CHORD_TOKEN.test(token[0]))) return null;
  return tokens.map((token) => ({ chord: token[0], position: token.index ?? 0 }));
}

function lineText(line?: Line): string {
  if (!line) return "";
  if (line.type === "lyrics") return line.text ?? "";
  if (line.type === "tab") return (line.lines ?? []).join("\n");
  return "";
}

function isStaffSource(line?: Line): boolean {
  if (!line) return false;
  if (line.type === "tab") return (line.lines ?? [line.text ?? ""]).some((entry) => isTabStaffLine(entry));
  return line.type === "lyrics" && isTabStaffLine(line.text ?? "");
}

function staffLinesOf(line: Line): string[] {
  if (line.type === "tab")
    return (line.lines ?? [line.text ?? ""]).filter((entry) => isTabStaffLine(entry) || isRepeatLine(entry));
  return [line.text ?? ""];
}

function attachContext(lines: Line[], start: number, end: number, staff: TabStaffData & { repeat: string | null }) {
  const before = lines[start - 1];
  const after = lines[end];
  const attached: {
    chords?: Chord[];
    lyrics?: TabLyrics;
    repeat: string | null;
    consumeBefore: number;
    consumeAfter: number;
  } = { repeat: staff.repeat, consumeBefore: 0, consumeAfter: 0 };

  if (before?.type === "chords" && before.chords?.length) {
    attached.chords = before.chords;
    attached.consumeBefore = 1;
  } else if (before?.type === "lyrics") {
    const chords = chordLineFromText(before.text ?? "");
    if (chords) {
      attached.chords = chords;
      attached.consumeBefore = 1;
    } else if ((before.text ?? "").trim()) {
      const synced = looksSynced(before.text ?? "", staff.columns);
      attached.lyrics = {
        text: before.text ?? "",
        placement: "above",
        synced,
        ...(synced ? { tokens: lyricTokens(before.text ?? "", staff.prefix) } : {}),
      };
      attached.consumeBefore = 1;
    }
  }

  if (!attached.repeat && isRepeatLine(lineText(after))) {
    attached.repeat = normalizeRepeat(lineText(after));
    attached.consumeAfter = 1;
  } else if (
    !attached.lyrics &&
    after?.type === "lyrics" &&
    (after.text ?? "").trim() &&
    !isTabStaffLine(after.text ?? "") &&
    !isRepeatLine(after.text ?? "")
  ) {
    const synced = looksSynced(after.text ?? "", staff.columns);
    attached.lyrics = {
      text: after.text ?? "",
      placement: "below",
      synced,
      ...(synced ? { tokens: lyricTokens(after.text ?? "", staff.prefix) } : {}),
    };
    attached.consumeAfter = 1;
  }

  const maybeRepeat = lines[end + attached.consumeAfter];
  if (!attached.repeat && isRepeatLine(lineText(maybeRepeat))) {
    attached.repeat = normalizeRepeat(lineText(maybeRepeat));
    attached.consumeAfter += 1;
  }

  return attached;
}

/** Groups ASCII tab lines, including already stored tab blocks, into structured staves. */
export function prepareReaderLines(lines: Line[]): Line[] {
  const source = lines ?? [];
  const output: Line[] = [];
  let index = 0;
  while (index < source.length) {
    const current = source[index];
    if (current.type === "tab" && current.staff?.strings?.length && !(current.lines ?? []).some((entry) => isTabStaffLine(entry))) {
      output.push(current);
      index += 1;
      continue;
    }
    if (!isStaffSource(current)) {
      output.push(current);
      index += 1;
      continue;
    }
    let end = index;
    const collected: string[] = [];
    while (end < source.length && isStaffSource(source[end])) {
      collected.push(...staffLinesOf(source[end]));
      end += 1;
    }
    const staffLines = collected.filter((line) => isTabStaffLine(line));
    const trailingRepeat = collected.find((line) => isRepeatLine(line));
    const staves = parseTabBlock(staffLines);
    if (!staves.length) {
      for (let cursor = index; cursor < end; cursor += 1) output.push(source[cursor]);
      index = end;
      continue;
    }
    const context = attachContext(source, index, end, {
      ...staves[0].staff,
      repeat: staves[0].staff.repeat || (trailingRepeat ? normalizeRepeat(trailingRepeat) : null),
    });
    const carried = source.slice(index, end).find((line) => line.type === "tab");
    if (context.consumeBefore) output.pop();
    staves.forEach((entry, staffIndex) => {
      const last = staffIndex === staves.length - 1;
      const tab: Line = {
        type: "tab",
        lines: entry.lines,
        staff: {
          labels: entry.staff.labels,
          columns: entry.staff.columns,
          prefix: entry.staff.prefix,
          strings: entry.staff.strings,
          bars: entry.staff.bars,
        },
      };
      if (staffIndex === 0 && context.chords) tab.chords = context.chords;
      else if (staffIndex === 0 && carried?.chords) tab.chords = carried.chords;
      if (last && context.lyrics) tab.lyrics = context.lyrics;
      else if (staffIndex === 0 && context.lyrics?.placement === "above") tab.lyrics = context.lyrics;
      else if (last && carried?.lyrics) tab.lyrics = carried.lyrics;
      if (last && (context.repeat || entry.staff.repeat)) tab.repeat = context.repeat || entry.staff.repeat || undefined;
      else if (entry.staff.repeat) tab.repeat = entry.staff.repeat;
      else if (last && carried?.repeat) tab.repeat = carried.repeat;
      output.push(tab);
    });
    index = end + context.consumeAfter;
  }
  return output;
}
