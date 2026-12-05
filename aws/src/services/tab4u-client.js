import { setDefaultResultOrder } from "node:dns";

const TAB4U_ORIGIN = "https://www.tab4u.com";
const MAX_RESPONSE_BYTES = 1024 * 1024;
const TIMEOUT_MS = 10_000;
const SONG_TIMEOUT_MS = 30_000;
const SEARCH_CACHE_TTL_MS = 5 * 60_000;
const SEARCH_CACHE_LIMIT = 50;

// Lambda has IPv4 internet egress, while Tab4U advertises IPv6 addresses first.
// Prefer a reachable address instead of waiting for the request timeout.
setDefaultResultOrder("ipv4first");

function badRequest(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

function unavailable() {
  return Object.assign(new Error("Tab4U is temporarily unavailable"), {
    statusCode: 502,
    code: "TAB4U_UNAVAILABLE",
  });
}

function normalizeArtist(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase().replace(/[\u200e\u200f\s]+/g, " ").trim();
}

function decodeHtml(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&quot;/gi, '"').replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ").trim();
}

function fieldFrom(content, className) {
  const pattern = new RegExp(`<div\\b[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/div>`, "i");
  return decodeHtml(content.match(pattern)?.[1]);
}

export function parseTab4uSearchResults(html) {
  const results = [];
  const anchors = String(html ?? "").matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi);
  for (const [, attributes, content] of anchors) {
    const classes = attributes.match(/\bclass\s*=\s*(["'])(.*?)\1/i)?.[2]?.split(/\s+/) ?? [];
    if (!classes.includes("ruSongLink")) continue;
    const href = decodeHtml(attributes.match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2]);
    let sourceUrl;
    try {
      sourceUrl = new URL(href, TAB4U_ORIGIN);
      if (sourceUrl.protocol !== "https:" || sourceUrl.hostname !== "www.tab4u.com" || sourceUrl.port || sourceUrl.username || sourceUrl.password) continue;
    } catch { continue; }
    const id = sourceUrl.pathname.match(/^\/tabs\/songs\/(\d+)_.*\.html$/i)?.[1];
    const title = fieldFrom(content, "sNameI19").replace(/\s*\/\s*$/, "");
    const artist = fieldFrom(content, "aNameI19");
    if (!id || !title || !artist) continue;
    results.push({ id, title, artist, source_url: sourceUrl.toString() });
  }
  return results;
}

export function parseTab4uArtistPage(html, artistUrl, offset = 0) {
  const safeUrl = validateTab4uArtistUrl(artistUrl);
  const source = String(html ?? "");
  const name = decodeHtml(source.match(/<h1\b[^>]*id=(['"])artistNameInArt\1[^>]*>([\s\S]*?)<\/h1>/i)?.[2]);
  if (!name) throw unavailable();
  const songs = [];
  for (const [, attributes, content] of source.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    if (!classNames(attributes).includes("searchLink")) continue;
    const href = decodeHtml(attributes.match(/\bhref\s*=\s*(['"])(.*?)\1/i)?.[2]);
    let songUrl;
    try { songUrl = new URL(href, safeUrl); } catch { continue; }
    if (songUrl.protocol !== "https:" || songUrl.hostname !== "www.tab4u.com" || songUrl.port || songUrl.username || songUrl.password || !/^\/tabs\/songs\/\d+_[^/]+\.html$/i.test(songUrl.pathname)) continue;
    const title = decodeHtml(content.match(/<span\b[^>]*class=(['"])[^'"]*\bsongNameInArtList\b[^'"]*\1[^>]*>([\s\S]*?)<\/span>/i)?.[2]);
    const id = songUrl.pathname.match(/\/tabs\/songs\/(\d+)_/i)?.[1];
    if (title && id) songs.push({ id, title, artist: name, source_url: songUrl.toString(), search_source: "tab4u" });
  }
  if (!songs.length && !/<(?:table|tbody)\b/i.test(source)) throw unavailable();
  const nextHref = source.match(/<a\b[^>]*class=(['"])[^'"]*\bnextPre\b[^'"]*\1[^>]*href=(['"])(.*?)\2/i)?.[3];
  let nextOffset = null;
  try { if (nextHref) nextOffset = Number(new URL(nextHref, safeUrl).searchParams.get("s") ?? 0); } catch { /* malformed pagination is ignored */ }
  return { name, songs, page: Number(offset) || 0, nextPage: Number.isFinite(nextOffset) && nextOffset > Number(offset) ? nextOffset : null, artist_url: safeUrl };
}

export function buildTab4uSearchUrl(query) {
  const term = String(query ?? "").trim();
  if (!term) throw badRequest("query is required");
  if (term.length > 200) throw badRequest("query must be 200 characters or fewer");

  const url = new URL("/resultsSimple", TAB4U_ORIGIN);
  url.searchParams.set("tab", "songs");
  url.searchParams.set("q", term);
  return url.toString();
}

export function validateTab4uSongUrl(value) {
  let url;
  try { url = new URL(String(value)); } catch { throw badRequest("song_url must be an HTTPS Tab4U song URL"); }
  if (url.protocol !== "https:" || url.hostname !== "www.tab4u.com" || url.port || url.username || url.password || !/^\/tabs\/songs\/\d+_.*\.html$/i.test(url.pathname)) {
    throw badRequest("song_url must be an HTTPS Tab4U song URL");
  }
  url.search = "";
  url.hash = "";
  return url.toString();
}

export function validateTab4uArtistUrl(value) {
  let url;
  try { url = new URL(String(value), TAB4U_ORIGIN); } catch { throw badRequest("artist_url must be an HTTPS Tab4U artist URL"); }
  if (url.protocol !== "https:" || url.hostname !== "www.tab4u.com" || url.port || url.username || url.password || !/^\/tabs\/artists\/\d+_[^/]+\.html$/i.test(url.pathname)) {
    throw badRequest("artist_url must be an HTTPS Tab4U artist URL");
  }
  url.search = "";
  url.hash = "";
  return url.toString();
}

function classNames(attributes) {
  return attributes.match(/\bclass\s*=\s*(["'])(.*?)\1/i)?.[2]?.split(/\s+/) ?? [];
}

function musicalText(value, trim = true) {
  const decoded = String(value ?? "").replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&quot;/gi, '"').replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&")
    .replace(/[\r\n\t]/g, "");
  return trim ? decoded.trim() : decoded.trimEnd();
}

function chordLine(content) {
  const chords = [];
  const marked = String(content).replace(/<span\b([^>]*)>([\s\S]*?)<\/span>/gi, (whole, attributes, inner) => {
    if (!classNames(attributes).includes("c_C")) return inner;
    const chord = musicalText(inner);
    const marker = `\u0000${chords.length}\u0000`;
    chords.push({ chord, position: 0 });
    return marker;
  });
  const visible = musicalText(marked, false);
  let renderedLength = 0;
  let cursor = 0;
  for (const match of visible.matchAll(/\u0000(\d+)\u0000/g)) {
    renderedLength += match.index - cursor;
    const chord = chords[Number(match[1])];
    chord.position = renderedLength;
    renderedLength += chord.chord.length;
    cursor = match.index + match[0].length;
  }
  return chords.length ? { type: "chords", chords } : null;
}

// Tab4U draws a left-to-right arrow on these section titles.
const LTR_TITLE_MARKERS = ["מעבר", "בית", "verse", "פזמון", "chorus", "פתיחה", "intro", "bridge", "סולו", "solo", "סיום", "ending", "outro", "אינסטרומנטלי", "instrumen", "גיטרה ראשונה", "גיטרה שניה"];

function spanHasClass(html, className) {
  return [...String(html).matchAll(/<span\b([^>]*)>/gi)].some(([, attributes]) => classNames(attributes).includes(className));
}

/**
 * Whether a section title carries Tab4U's left-to-right arrow.
 * The page includes an empty dirLTRArrow span, or its script adds that span
 * when a known title is not yet marked titLine and the same table has two chords.
 */
function sectionReadsLeftToRight(tableHtml, songCellHtml) {
  if (spanHasClass(tableHtml, "dirLTRArrow")) return true;
  if (spanHasClass(tableHtml, "titLine")) return false;
  const text = musicalText(songCellHtml).toLowerCase();
  if (!text.includes(":")) return false;
  if (!LTR_TITLE_MARKERS.some((marker) => text.includes(marker))) return false;
  const chords = [...String(tableHtml).matchAll(/<span\b([^>]*)>/gi)].filter(([, attributes]) => classNames(attributes).includes("c_C"));
  return chords.length >= 2;
}

export function parseTab4uSongPage(html, sourceUrl) {
  const safeSourceUrl = validateTab4uSongUrl(sourceUrl);
  const songId = new URL(safeSourceUrl).pathname.match(/^\/tabs\/songs\/(\d+)_/)?.[1];
  const heading = String(html ?? "").match(/<h1\b[^>]*>[\s\S]*?אקורדים\s+לשיר\s+([\s\S]*?)\s+של\s+<a\b[^>]*class=(["'])[^"']*\bartistTitle\b[^"']*\2[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h1>/i);
  const title = decodeHtml(heading?.[1]);
  const artist = decodeHtml(heading?.[3]);
  const artistHref = heading?.[0].match(/<a\b[^>]*class=(['"])[^'"]*\bartistTitle\b[^'"]*\1[^>]*href=(['"])(.*?)\2/i)?.[3];
  let artistUrl = null;
  try { if (artistHref) artistUrl = validateTab4uArtistUrl(new URL(artistHref, safeSourceUrl).toString()); } catch { /* Ignore malformed provider links. */ }
  const content = String(html ?? "").match(/<div\b[^>]*id=(["'])songContentTPL\1[^>]*>([\s\S]*?)<\/div>/i)?.[2];
  if (!songId || !title || !artist || !content) throw unavailable();

  const sections = [];
  let current = { name: "Song", lines: [] };
  const pushSection = () => { if (current.lines.length) sections.push(current); };
  for (const [, , tableHtml] of content.matchAll(/<table\b([^>]*)>([\s\S]*?)<\/table>/gi)) {
    const cells = [...tableHtml.matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/gi)];
    const firstSongIndex = cells.findIndex(([, attributes]) => classNames(attributes).includes("song"));
    const arrow = firstSongIndex >= 0 && sectionReadsLeftToRight(tableHtml, cells[firstSongIndex][2]);
    for (let index = 0; index < cells.length; index += 1) {
      const [, attributes, inner] = cells[index];
      const classes = classNames(attributes);
      if (classes.includes("chords") || classes.includes("chords_en")) {
        const line = chordLine(inner);
        if (line) current.lines.push(line);
        continue;
      }
      if (!classes.includes("song")) continue;
      const sectionLabel = inner.match(/<span\b[^>]*class=(["'])[^"']*\btitLine\b[^"']*\1[^>]*>([\s\S]*?)<\/span>/i);
      const text = musicalText(inner);
      const shortLabel = !sectionLabel && text.length <= 30 && /[:：]$/.test(text);
      if (sectionLabel || shortLabel) {
        pushSection();
        current = {
          name: musicalText(sectionLabel?.[2] ?? text).replace(/[:：]\s*$/, "") || "Section",
          lines: [],
          ...(arrow && index === firstSongIndex ? { ltr: true } : {}),
        };
      } else if (text) {
        current.lines.push({ type: "lyrics", text });
      }
    }
  }
  pushSection();
  if (!sections.length) throw unavailable();
  return { id: songId, title, artist, source_url: safeSourceUrl, source_font: "cousine", ...(artistUrl ? { artist_url: artistUrl } : {}), sections };
}

async function readLimited(response) {
  const length = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(length) && length > MAX_RESPONSE_BYTES) throw unavailable();

  if (!response.body?.getReader) {
    const html = await response.text();
    if (Buffer.byteLength(html, "utf8") > MAX_RESPONSE_BYTES) throw unavailable();
    return html;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) throw unavailable();
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock?.();
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}

// Bounds each provider request, including reading the response body.
async function fetchHtml(url, fetchImpl, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let phase = "response_headers";
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      redirect: "manual",
      headers: {
        accept: "text/html",
        "user-agent": "chords-app-v5 Tab4U parser experiment",
      },
    });
    const contentType = response?.headers?.get?.("content-type") ?? "";
    if (!response?.ok || !/^text\/html\b/i.test(contentType)) throw unavailable();
    phase = "response_body";
    return { url, status: response.status, contentType, html: await readLimited(response) };
  } catch (error) {
    if (controller.signal.aborted) console.warn(JSON.stringify({ event: "tab4u_timeout", phase, attempt: 1 }));
    if (error?.statusCode) throw error;
    throw unavailable();
  } finally {
    clearTimeout(timer);
  }
}

export function createTab4uClient({ fetchImpl = fetch, timeoutMs = TIMEOUT_MS, songTimeoutMs = SONG_TIMEOUT_MS } = {}) {
  const searchCache = new Map();
  return {
    async search(query) {
      const url = buildTab4uSearchUrl(query);
      return fetchHtml(url, fetchImpl, timeoutMs);
    },
    async searchSongs(query) {
      const key = String(query ?? "").trim().toLocaleLowerCase("he");
      const cached = searchCache.get(key);
      if (cached && cached.expiresAt > Date.now()) return cached.value;
      const response = await this.search(query);
      const value = { results: parseTab4uSearchResults(response.html), source: "tab4u" };
      searchCache.set(key, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, value });
      if (searchCache.size > SEARCH_CACHE_LIMIT) searchCache.delete(searchCache.keys().next().value);
      return value;
    },
    async discoverArtist(query) {
      const term = String(query ?? "").trim();
      if (!term) throw badRequest("query is required");
      const found = await this.searchSongs(term);
      const candidate = found.results.find((item) => normalizeArtist(item.artist) === normalizeArtist(term));
      if (!candidate) return null;
      const result = await this.song(candidate.source_url, { timeoutMs });
      return result.song.artist_url ? { name: result.song.artist, artist_url: result.song.artist_url } : null;
    },
    async song(songUrl, { timeoutMs: requestTimeoutMs = songTimeoutMs } = {}) {
      const url = validateTab4uSongUrl(songUrl);
      const response = await fetchHtml(url, fetchImpl, requestTimeoutMs);
      return { song: parseTab4uSongPage(response.html, url), source: "tab4u" };
    },
    async artist(artistUrl, offset = 0) {
      const safeUrl = validateTab4uArtistUrl(artistUrl);
      const url = new URL(safeUrl);
      const currentOffset = Math.min(Math.max(Number.parseInt(offset, 10) || 0, 0), 4000);
      if (currentOffset > 0) {
        url.searchParams.set("s", String(currentOffset));
        url.searchParams.set("sort", "views");
      }
      const response = await fetchHtml(url.toString(), fetchImpl, timeoutMs);
      const parsed = parseTab4uArtistPage(response.html, safeUrl, currentOffset);
      return { ...parsed, nextPage: currentOffset >= 4000 ? null : parsed.nextPage, source: "tab4u" };
    },
  };
}
