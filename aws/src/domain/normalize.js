import { createHash } from "node:crypto";

export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function canonicalSourceUrl(value) {
  const input = String(value ?? "").trim();
  if (!input) throw new Error("source_url is required");
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("source_url must be an absolute URL");
  }
  url.hash = "";
  url.hostname = url.hostname.toLowerCase();
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith("utm_") || key === "ref" || key === "app") {
      url.searchParams.delete(key);
    }
  }
  url.searchParams.sort();
  return url.toString();
}

export function stableHash(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

export function deterministicSongId(sourceUrl) {
  const hash = stableHash(`source-url:${canonicalSourceUrl(sourceUrl)}`);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function sourceAliasKey(sourceUrl) {
  return `SOURCE_URL#${stableHash(canonicalSourceUrl(sourceUrl))}`;
}

export function ugAliasKey(tabId) {
  return tabId == null || String(tabId).trim() === "" ? null : `UG_TAB#${String(tabId).trim()}`;
}

export function artistKey(artist) {
  return normalizeText(artist) || "unknown";
}

export function searchBucket(term) {
  const normalized = normalizeText(term);
  if (normalized.length < 2) return null;
  return normalized.slice(0, 2);
}

export function buildSearchSuffixes(value) {
  const normalized = normalizeText(value);
  const suffixes = new Set();
  for (let index = 0; index < normalized.length; index += 1) {
    if (index === 0 || normalized[index - 1] === " ") {
      const suffix = normalized.slice(index).trim();
      if (suffix.length >= 2) suffixes.add(suffix);
    }
  }
  return [...suffixes];
}

const CHORD_ROOT = "[A-G](?:#|b|♯|♭)?";
const CHORD_DEGREE = "(?:6\\/9|13|11|9|7|6|5|4|2)";
const CHORD_ALT = "(?:[#b♯♭+-](?:13|11|9|5))";
const CHORD_PAREN_ITEM =
  "(?:add[#b♯♭+-]?(?:13|11|9|6|4|2)|sus[24]?|no[35]|[Mm]aj(?:13|11|9|7)|M(?:13|11|9|7)|Δ(?:13|11|9|7)?|[#b♯♭+-](?:13|11|9|5)|(?:13|11|9))";
const CHORD_PAREN = `\\(${CHORD_PAREN_ITEM}(?:,${CHORD_PAREN_ITEM})*\\)`;
const CHORD_STANDALONE_MODIFIER = `(?:sus[24]?|add[#b♯♭+-]?(?:13|11|9|6|4|2)|${CHORD_PAREN})`;
const CHORD_MODIFIER = `(?:sus[24]?|add[#b♯♭+-]?(?:13|11|9|6|4|2)|${CHORD_ALT}|${CHORD_PAREN})`;
const CHORD_QUALITY = [
  "ø7?",
  "(?:dim(?:7|[Mm]aj7|M7)?|°7?|o7)",
  "(?:aug(?:13|11|9|7|[Mm]aj7|M7)?|\\+(?:13|11|9|7|5|[Mm]aj7|M7)?)",
  "(?:(?:min|m)(?:[Mm]aj|M|Δ)(?:13|11|9|7))",
  "(?:[Mm]aj(?:13|11|9|7)?|M(?:13|11|9|7)|Δ(?:13|11|9|7)?)",
  `(?:(?:min|m)${CHORD_DEGREE}?)`,
  "(?:6\\/9|7alt|13|11|9|7|6|5|4|2)",
].join("|");

export const CHORD_TOKEN_PATTERN = new RegExp(
  `^(?:N\\.C\\.|${CHORD_ROOT}(?:(?:${CHORD_QUALITY})${CHORD_MODIFIER}*|${CHORD_STANDALONE_MODIFIER}*)(?:\\/${CHORD_ROOT})?)$`,
);

/** Returns true when a whitespace-free token is a recognized chord symbol. */
export function isChordToken(value) {
  const trimmed = String(value ?? "").trim();
  return Boolean(trimmed) && CHORD_TOKEN_PATTERN.test(trimmed);
}

/**
 * Normalizes equivalent chord spellings to the canonical catalog shape name
 * (e.g. `F#m7-5`, `F#m7♭5`, `F#ø7`, `F#ø` -> `F#m7b5`; `C°7`, `Co7` -> `Cdim7`;
 * `C+` -> `Caug`; `G7+5` -> `G7#5`; `CmM7`, `Cm(maj7)` -> `CmMaj7`).
 */
export function canonicalChordName(value) {
  const trimmed = String(value ?? "").trim().replace(/\s+/g, "");
  if (!trimmed || trimmed === "N.C.") return trimmed;

  const slashMatch = trimmed.match(/^(.*)\/([A-Ga-g](?:#|b|♯|♭)?)$/);
  const main = slashMatch ? slashMatch[1] : trimmed;
  const rawBass = slashMatch ? slashMatch[2] : "";
  const bass = rawBass
    ? `${rawBass[0].toUpperCase()}${rawBass.slice(1).replace(/♯/g, "#").replace(/♭/g, "b")}`
    : "";

  const rootMatch = main.match(/^([A-Ga-g](?:#|b|♯|♭)?)(.*)$/);
  if (!rootMatch) return trimmed;

  const rawRoot = rootMatch[1];
  const root = `${rawRoot[0].toUpperCase()}${rawRoot.slice(1).replace(/♯/g, "#").replace(/♭/g, "b")}`;
  let suffix = rootMatch[2].replace(/♯/g, "#").replace(/♭/g, "b");

  if (/^ø7?$/.test(suffix)) {
    suffix = "m7b5";
  } else if (suffix === "°") {
    suffix = "dim";
  } else if (suffix === "°7" || suffix === "o7") {
    suffix = "dim7";
  } else if (/^\+(?:13|11|9|7|5|[Mm]aj7|M7)?$/.test(suffix)) {
    const ext = suffix.slice(1);
    if (!ext || ext === "5") {
      suffix = "aug";
    } else if (/^(?:[Mm]aj|M)7$/.test(ext)) {
      suffix = "augMaj7";
    } else {
      suffix = `aug${ext}`;
    }
  } else {
    suffix = suffix.replace(/^min/, "m");
    suffix = suffix.replace(/^m\((?:[Mm]aj|M|Δ)(13|11|9|7)?\)/, (_, deg) => `mMaj${deg || "7"}`);
    suffix = suffix.replace(/^m(?:[Mm]aj|M|Δ)(13|11|9|7)/, "mMaj$1");
    suffix = suffix.replace(/^Δ(13|11|9|7)?/, (_, deg) => `maj${deg || "7"}`);
    suffix = suffix.replace(/^(?:[Mm]aj|M)(13|11|9|7)/, "maj$1");
    suffix = suffix.replace(/^Maj$/, "maj");
    suffix = suffix.replace(/^dim(?:[Mm]aj|M)7/, "dimMaj7");
    suffix = suffix.replace(/\((add[#b+-]?(?:13|11|9|6|4|2)|sus[24]?)\)/g, "$1");
    let previous = "";
    while (previous !== suffix) {
      previous = suffix;
      suffix = suffix.replace(/([^\s])\(([#b+-](?:13|11|9|5))\)/, "$1$2");
    }
    suffix = suffix.replace(/-(13|9|5)/g, "b$1").replace(/\+(11|9|5)/g, "#$1");
  }

  return bass ? `${root}${suffix}/${bass}` : `${root}${suffix}`;
}

export function normalizeChordName(value) {
  return canonicalChordName(value).toLocaleLowerCase("en-US");
}

export function normalizeTuning(value) {
  return String(value ?? "").trim() || "Standard";
}

export function inferInstrument(sourceUrl, tabType = "") {
  const value = `${sourceUrl ?? ""} ${tabType ?? ""}`.toLowerCase();
  if (value.includes("ukulele")) return "ukulele";
  if (value.includes("bass")) return "bass";
  return value.trim() ? "guitar" : "unknown";
}

export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
