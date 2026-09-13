const UG_SEARCH_ORIGIN = "https://www.ultimate-guitar.com";
const UG_TAB_HOST = "tabs.ultimate-guitar.com";
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 12_000;
const allowedTypes = new Set(["chords", "tabs", "bass tabs", "ukulele chords"]);

function unavailable() {
  return Object.assign(new Error("Ultimate Guitar is temporarily unavailable"), { statusCode: 502, code: "UG_UNAVAILABLE" });
}
function badRequest(message) { return Object.assign(new Error(message), { statusCode: 400 }); }

export function validateUgTabUrl(value) {
  let url;
  try { url = new URL(String(value)); } catch { throw badRequest("tab_url must be an HTTPS Ultimate Guitar tab URL"); }
  if (url.protocol !== "https:" || url.hostname !== UG_TAB_HOST || url.port || url.username || url.password || !url.pathname.startsWith("/tab/")) {
    throw badRequest("tab_url must be an HTTPS Ultimate Guitar tab URL");
  }
  return url.toString();
}

function decodeAttribute(value) {
  return String(value).replace(/&quot;|&#34;/gi, '"').replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number.parseInt(code, 10))).replace(/&amp;/gi, "&");
}

export function extractStorePageData(html) {
  const tags = String(html ?? "").match(/<div\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const classMatch = tag.match(/\bclass\s*=\s*(["'])(.*?)\1/i);
    if (!classMatch || !classMatch[2].split(/\s+/).includes("js-store")) continue;
    const dataMatch = tag.match(/\bdata-content\s*=\s*(["'])([\s\S]*?)\1/i);
    if (!dataMatch) continue;
    try {
      const parsed = JSON.parse(decodeAttribute(dataMatch[2]));
      // Current SSR serializes a top-level bootstrap object with its Redux-like
      // state under `store`; retain the direct form for older static pages.
      const pageData = parsed?.store?.page?.data ?? parsed?.page?.data;
      if (pageData && typeof pageData === "object") return pageData;
    } catch { throw unavailable(); }
  }
  throw unavailable();
}

async function readLimited(response) {
  const length = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(length) && length > MAX_RESPONSE_BYTES) throw unavailable();
  if (!response.body?.getReader) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) throw unavailable();
    return text;
  }
  const reader = response.body.getReader(); const chunks = []; let total = 0;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; total += value.byteLength; if (total > MAX_RESPONSE_BYTES) throw unavailable(); chunks.push(value); } }
  finally { reader.releaseLock?.(); }
  return new TextDecoder().decode(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))));
}

async function fetchPage(fetchImpl, url) {
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, { signal: controller.signal, redirect: "manual", headers: { accept: "text/html" } });
    if (!response?.ok) throw unavailable();
    return extractStorePageData(await readLimited(response));
  } catch (error) { if (error?.statusCode) throw error; throw unavailable(); }
  finally { clearTimeout(timer); }
}

function typeOf(result) { return String(result.type ?? result.tab_type ?? "").trim(); }
export function mapUgSearchResults(pageData) {
  const results = Array.isArray(pageData?.results) ? pageData.results : [];
  return results.flatMap((item) => {
    const type = typeOf(item);
    if (!allowedTypes.has(type.toLowerCase()) || /\b(pro|official)\b/i.test(type)) return [];
    const sourceUrl = item.tab_url ?? item.url; const id = item.id ?? item.tab_id;
    if (id == null || !item.song_name || !item.artist_name || !sourceUrl) return [];
    let safeSourceUrl;
    try { safeSourceUrl = validateUgTabUrl(sourceUrl); } catch { return []; }
    return [{ id: String(id), title: String(item.song_name), artist: String(item.artist_name), type,
      votes: Number(item.votes) || 0, rating: Number(item.rating) || 0, source_url: safeSourceUrl,
      album_cover_url: item.album_cover?.web_album_cover?.small ?? item.album_cover_url ?? undefined }];
  });
}

export function createUgCollector({ fetchImpl = fetch } = {}) {
  return {
    async search({ query, page = 1 }) {
      const term = String(query ?? "").trim();
      if (!term) throw badRequest("query is required");
      if (term.length > 200) throw badRequest("query must be 200 characters or fewer");
      const currentPage = Math.min(Math.max(Number.parseInt(page, 10) || 1, 1), 100);
      const snapshot = await fetchPage(fetchImpl, `${UG_SEARCH_ORIGIN}/search.php?search_type=title&value=${encodeURIComponent(term)}&page=${currentPage}`);
      const pagination = snapshot.pagination ?? {}; const current = Number(pagination.current ?? currentPage) || currentPage; const total = Number(pagination.total ?? current) || current;
      return { results: mapUgSearchResults(snapshot), hasMore: current < total, source: "ug" };
    },
    async collect(tabUrl, votes, ingestion) {
      const sourceUrl = validateUgTabUrl(tabUrl);
      try { return await ingestion.ingest({ tab_url: sourceUrl, votes }); }
      catch (error) {
        if (error?.statusCode !== 409) throw error;
        return ingestion.ingest({ tab_url: sourceUrl, votes, page_data: await fetchPage(fetchImpl, sourceUrl) });
      }
    },
  };
}
