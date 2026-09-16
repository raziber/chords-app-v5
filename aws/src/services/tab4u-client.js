const TAB4U_ORIGIN = "https://www.tab4u.com";
const MAX_RESPONSE_BYTES = 1024 * 1024;
const TIMEOUT_MS = 10_000;

function badRequest(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

function unavailable() {
  return Object.assign(new Error("Tab4U is temporarily unavailable"), {
    statusCode: 502,
    code: "TAB4U_UNAVAILABLE",
  });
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

export function buildTab4uSearchUrl(query) {
  const term = String(query ?? "").trim();
  if (!term) throw badRequest("query is required");
  if (term.length > 200) throw badRequest("query must be 200 characters or fewer");

  const url = new URL("/resultsSimple", TAB4U_ORIGIN);
  url.searchParams.set("tab", "songs");
  url.searchParams.set("q", term);
  return url.toString();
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

export function createTab4uClient({ fetchImpl = fetch } = {}) {
  return {
    async search(query) {
      const url = buildTab4uSearchUrl(query);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const response = await fetchImpl(url, {
          signal: controller.signal,
          redirect: "manual",
          headers: {
            accept: "text/html",
            "user-agent": "chords-app-v5 Tab4U search experiment",
          },
        });
        const contentType = response?.headers?.get?.("content-type") ?? "";
        if (!response?.ok || !/^text\/html\b/i.test(contentType)) throw unavailable();
        return {
          url,
          status: response.status,
          contentType,
          html: await readLimited(response),
        };
      } catch (error) {
        if (error?.statusCode) throw error;
        throw unavailable();
      } finally {
        clearTimeout(timer);
      }
    },
    async searchSongs(query) {
      const response = await this.search(query);
      return { results: parseTab4uSearchResults(response.html), source: "tab4u" };
    },
  };
}
