/**
 * Detects ASCII tablature and turns each staff into structured marks.
 *
 * A staff line is a string label, a bar, and a body of dashes, frets, and
 * technique glyphs or words such as full. Consecutive staff lines form one or more staves. Nearby
 * chord lines stay attached by column. Nearby lyric or annotation lines attach
 * only when they sit directly against the staff; they are column-synced only
 * when their spacing matches the tab grid.
 */

const STAFF_LINE = /^\s*([A-Ga-g](?:#|b|♯|♭)?)\s*\|{1,2}(.*)$/;
const REPEAT_SUFFIX = /(?:\s+|\|)(\(?\s*(?:x\s*\d+|\d+\s*x|repeat(?:\s+x?\s*\d+)?)\s*\)?)\s*$/i;
const REPEAT_LINE = /^\s*(\(?\s*(?:x\s*\d+|\d+\s*x|repeat(?:\s+x?\s*\d+)?)\s*\)?)\s*$/i;
const TAB_BODY = /^[\s0-9A-Za-z/\\~^*.()[\]{}|:\-–—=]*$/;
const TECHNIQUE = /[/\\~^*]/;
const CHORD_TOKEN = /^[A-G](?:#|b)?(?:maj|min|dim|aug|sus|add|m)?\d*(?:sus\d+|add\d+)?(?:\/[A-G](?:#|b)?)?$/;

function normalizeRepeat(value) {
  const text = String(value ?? "").replace(/[()]/g, "").replace(/\s+/g, "").toLowerCase();
  const times = text.match(/x(\d+)/) || text.match(/(\d+)x/) || text.match(/repeatx?(\d+)/);
  if (times) return `x${times[1]}`;
  if (text === "repeat") return "repeat";
  return String(value ?? "").trim();
}

function splitRepeat(line) {
  const match = String(line ?? "").match(REPEAT_SUFFIX);
  if (!match) return { body: String(line ?? ""), repeat: null };
  return { body: String(line).slice(0, match.index).trimEnd(), repeat: normalizeRepeat(match[1]) };
}

/** True when a line looks like one tablature string, including alternate tunings. */
export function isTabStaffLine(line) {
  const { body } = splitRepeat(line);
  const match = body.match(STAFF_LINE);
  if (!match) return false;
  const staff = match[2] ?? "";
  if (staff.length < 3 || !TAB_BODY.test(staff)) return false;
  return /[-–—0-9]/.test(staff);
}

export function isRepeatLine(line) {
  return REPEAT_LINE.test(String(line ?? "").trim());
}

function prefixLength(line) {
  const { body } = splitRepeat(line);
  const match = body.match(STAFF_LINE);
  if (!match) return 0;
  return body.length - (match[2] ?? "").length;
}

function tokenizeBody(body) {
  const marks = [];
  const bars = [];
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

function sameLabel(left, right) {
  return String(left ?? "").toLowerCase() === String(right ?? "").toLowerCase();
}

function staffSizeOf(labels) {
  // A repeated opening label marks the next stacked staff. The last string of a
  // single staff can share that label, so a repeat only counts when it starts
  // another complete staff rather than closing the current one.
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

function parseStaffLines(rawLines) {
  const parsed = rawLines.map((line) => {
    const { body, repeat } = splitRepeat(line);
    const match = body.match(STAFF_LINE);
    const label = match[1];
    const staffBody = match[2] ?? "";
    const tokens = tokenizeBody(staffBody);
    return { raw: line, label, repeat, prefix: prefixLength(line), ...tokens };
  });
  const columns = Math.max(0, ...parsed.map((line) => line.columns));
  const bars = [...new Set(parsed.flatMap((line) => line.bars))].sort((left, right) => left - right);
  const repeat = parsed.map((line) => line.repeat).find(Boolean) ?? null;
  return {
    labels: parsed.map((line) => line.label),
    columns,
    prefix: Math.max(0, ...parsed.map((line) => line.prefix)),
    strings: parsed.map((line) => ({ label: line.label, marks: line.marks })),
    bars,
    repeat,
  };
}

/** Parses consecutive ASCII staff lines into one or more structured staves. */
export function parseTabBlock(rawLines) {
  const lines = (rawLines ?? []).map((line) => String(line ?? "").replace(/\r/g, "").trimEnd()).filter((line) => isTabStaffLine(line));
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

function lyricTokens(text, prefix) {
  return [...String(text ?? "").matchAll(/\S+/g)].map((token) => ({
    text: token[0],
    column: Math.max(0, (token.index ?? 0) - prefix),
  }));
}

function looksSynced(text, columns) {
  const value = String(text ?? "");
  if (!value.trim()) return false;
  if (/\S {2,}\S/.test(value)) return true;
  return value.length >= Math.min(columns, 12) && /\s{2,}/.test(value);
}

function chordLineFromText(text) {
  const tokens = [...String(text ?? "").matchAll(/\S+/g)];
  if (!tokens.length || !tokens.every((token) => CHORD_TOKEN.test(token[0]))) return null;
  return tokens.map((token) => ({ chord: token[0], position: token.index ?? 0 }));
}

function lineText(line) {
  if (!line) return "";
  if (line.type === "lyrics") return line.text ?? "";
  if (line.type === "tab") return (line.lines ?? []).join("\n");
  return "";
}

function isStaffSource(line) {
  if (!line) return false;
  if (line.type === "tab") return (line.lines ?? [line.text ?? ""]).some((entry) => isTabStaffLine(entry));
  return line.type === "lyrics" && isTabStaffLine(line.text);
}

function staffLinesOf(line) {
  if (line.type === "tab") return (line.lines ?? [line.text ?? ""]).filter((entry) => isTabStaffLine(entry) || isRepeatLine(entry));
  return [line.text ?? ""];
}

function attachContext(lines, start, end, staff) {
  const before = lines[start - 1];
  const after = lines[end];
  const attached = { chords: undefined, lyrics: undefined, repeat: staff.repeat, consumeBefore: 0, consumeAfter: 0 };

  if (before?.type === "chords" && before.chords?.length) {
    attached.chords = before.chords;
    attached.consumeBefore = 1;
  } else if (before?.type === "lyrics") {
    const chords = chordLineFromText(before.text);
    if (chords) {
      attached.chords = chords;
      attached.consumeBefore = 1;
    } else if ((before.text ?? "").trim()) {
      const synced = looksSynced(before.text, staff.columns);
      attached.lyrics = {
        text: before.text,
        placement: "above",
        synced,
        ...(synced ? { tokens: lyricTokens(before.text, staff.prefix) } : {}),
      };
      attached.consumeBefore = 1;
    }
  }

  if (!attached.repeat && isRepeatLine(lineText(after))) {
    attached.repeat = normalizeRepeat(lineText(after));
    attached.consumeAfter = 1;
  } else if (!attached.lyrics && after?.type === "lyrics" && (after.text ?? "").trim() && !isTabStaffLine(after.text) && !isRepeatLine(after.text)) {
    const synced = looksSynced(after.text, staff.columns);
    attached.lyrics = {
      text: after.text,
      placement: "below",
      synced,
      ...(synced ? { tokens: lyricTokens(after.text, staff.prefix) } : {}),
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

/**
 * Rewrites parsed song lines so tablature is stored as structured staves.
 * Existing chord, lyric, and title lines stay in place unless they belong to a staff.
 */
export function structureTabLines(lines) {
  const source = Array.isArray(lines) ? lines : [];
  const output = [];
  let index = 0;
  while (index < source.length) {
    if (!isStaffSource(source[index])) {
      output.push(source[index]);
      index += 1;
      continue;
    }
    let end = index;
    const collected = [];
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
    const context = attachContext(source, index, end, { ...staves[0].staff, repeat: staves[0].staff.repeat || (trailingRepeat ? normalizeRepeat(trailingRepeat) : null) });
    if (context.consumeBefore) output.pop();
    staves.forEach((entry, staffIndex) => {
      const last = staffIndex === staves.length - 1;
      output.push({
        type: "tab",
        lines: entry.lines,
        staff: {
          labels: entry.staff.labels,
          columns: entry.staff.columns,
          prefix: entry.staff.prefix,
          strings: entry.staff.strings,
          bars: entry.staff.bars,
        },
        ...(staffIndex === 0 && context.chords ? { chords: context.chords } : {}),
        ...(last && context.lyrics ? { lyrics: context.lyrics } : staffIndex === 0 && context.lyrics?.placement === "above" ? { lyrics: context.lyrics } : {}),
        ...(last && (context.repeat || entry.staff.repeat) ? { repeat: context.repeat || entry.staff.repeat } : entry.staff.repeat ? { repeat: entry.staff.repeat } : {}),
      });
    });
    index = end + context.consumeAfter;
  }
  return output;
}
