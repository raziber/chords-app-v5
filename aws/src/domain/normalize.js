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

export function normalizeChordName(value) {
  return String(value ?? "").trim().toLocaleLowerCase("en-US").replace(/\s+/g, "");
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
